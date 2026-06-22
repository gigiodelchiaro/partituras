/**
 * Asset upload (multipart, with on-upload transcoding/compression), auth-checked
 * streaming download with HTTP Range support (audio seeking, large PDFs), and
 * delete. Files are never served from a public folder — always through here.
 */
import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../types.ts";
import { assets, parts, pieces } from "../db/schema.ts";
import { requireAuth } from "../middleware/auth.ts";
import { HttpError, notFound, badRequest } from "../lib/errors.ts";
import { assetKindEnum, validateUpload } from "../validators/assets.ts";
import { processUpload, deleteFile, absolutePath } from "../lib/storage.ts";

/** Stream a file, honouring a Range request for seeking/partial download. */
function streamFile(c: Context, path: string, mime: string, filename: string): Response {
  const file = Bun.file(path);
  const total = file.size;
  const baseHeaders: Record<string, string> = {
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "Content-Disposition": `inline; filename="${encodeURIComponent(filename)}"`,
  };

  const range = c.req.header("Range");
  if (!range) {
    return new Response(file, { headers: { ...baseHeaders, "Content-Length": String(total) } });
  }

  const m = /bytes=(\d*)-(\d*)/.exec(range);
  const start = m && m[1] ? Number.parseInt(m[1], 10) : 0;
  const end = m && m[2] ? Number.parseInt(m[2], 10) : total - 1;
  if (Number.isNaN(start) || start >= total || end >= total || start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
  }

  return new Response(file.slice(start, end + 1), {
    status: 206,
    headers: { ...baseHeaders, "Content-Range": `bytes ${start}-${end}/${total}`, "Content-Length": String(end - start + 1) },
  });
}

export function assetRoutes() {
  const r = new Hono<AppEnv>();
  // Per-route auth (not a catch-all) so mounting at "/" doesn't intercept other
  // unmatched /api paths — see routes/meta.ts.

  // Upload an asset to a piece (optionally bound to a part).
  r.post("/pieces/:id/assets", requireAuth, async (c) => {
    const pieceId = c.req.param("id");
    const db = c.get("db");

    const [piece] = await db.select({ id: pieces.id }).from(pieces).where(eq(pieces.id, pieceId)).limit(1);
    if (!piece) throw notFound();

    const form = await c.req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw badRequest();

    const kindParse = assetKindEnum.safeParse(form.get("kind"));
    if (!kindParse.success) throw badRequest();
    const kind = kindParse.data;

    const partId = (form.get("partId") as string | null) || null;
    if (partId) {
      const [part] = await db
        .select({ id: parts.id })
        .from(parts)
        .where(and(eq(parts.id, partId), eq(parts.pieceId, pieceId)))
        .limit(1);
      if (!part) throw badRequest();
    }

    validateUpload(kind, file.name, file.size);

    const stored = await processUpload({
      pieceId,
      kind,
      originalName: file.name,
      mime: file.type,
      bytes: await file.arrayBuffer(),
    });

    const [asset] = await db
      .insert(assets)
      .values({
        pieceId,
        partId,
        kind,
        filename: stored.filename,
        storagePath: stored.storagePath,
        mime: stored.mime,
        sizeBytes: stored.sizeBytes,
        originalSizeBytes: stored.originalSizeBytes,
      })
      .returning();
    return c.json(asset, 201);
  });

  // Stream an asset (with Range support).
  r.get("/assets/:id", requireAuth, async (c) => {
    const db = c.get("db");
    const [asset] = await db.select().from(assets).where(eq(assets.id, c.req.param("id"))).limit(1);
    if (!asset) throw notFound();
    const path = absolutePath(asset.storagePath);
    if (!(await Bun.file(path).exists())) throw notFound();
    return streamFile(c, path, asset.mime, asset.filename);
  });

  r.delete("/assets/:id", requireAuth, async (c) => {
    const db = c.get("db");
    const [asset] = await db.delete(assets).where(eq(assets.id, c.req.param("id"))).returning();
    if (!asset) throw notFound();
    await deleteFile(asset.storagePath);
    return c.body(null, 204);
  });

  return r;
}

export { HttpError };
