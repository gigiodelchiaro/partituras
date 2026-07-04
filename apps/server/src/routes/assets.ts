/**
 * Asset upload (multipart, with on-upload transcoding/compression), auth-checked
 * streaming download with HTTP Range support (audio seeking, large PDFs), and
 * delete. Files are never served from a public folder — always through here.
 */
import { Hono } from "hono";
import { and, eq, max } from "drizzle-orm";
import type { AppEnv } from "../types.ts";
import { assets, parts, pieces } from "../db/schema.ts";
import type { DB } from "../db/client.ts";
import type { Asset } from "../db/schema.ts";
import { requireAuth } from "../middleware/auth.ts";
import { notFound, badRequest, HttpError } from "../lib/errors.ts";
import { assetKindEnum, assetUpdateSchema, validateUpload } from "../validators/assets.ts";
import { parse } from "../lib/validate.ts";
import { processUpload, storeBytes, deleteFile, absolutePath } from "../lib/storage.ts";
import { musicXmlText, listParts, extractPart, renderScorePdf } from "../lib/notation.ts";
import { streamFile } from "../lib/stream.ts";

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

  // Reassign an asset to a part (existing id, null to unbind, or a new label
  // which creates the part inline and appends it after the current last one).
  r.patch("/assets/:id", requireAuth, async (c) => {
    const db = c.get("db");
    const input = parse(assetUpdateSchema, await c.req.json());
    const [asset] = await db.select().from(assets).where(eq(assets.id, c.req.param("id"))).limit(1);
    if (!asset) throw notFound();

    let partId: string | null;
    if (input.newPartLabel) {
      const [{ maxOrder } = { maxOrder: null }] = await db
        .select({ maxOrder: max(parts.sortOrder) })
        .from(parts)
        .where(eq(parts.pieceId, asset.pieceId));
      const [part] = await db
        .insert(parts)
        .values({ pieceId: asset.pieceId, label: input.newPartLabel, sortOrder: (maxOrder ?? -1) + 1 })
        .returning({ id: parts.id });
      partId = part!.id;
    } else {
      partId = input.partId ?? null;
      if (partId) {
        const [part] = await db
          .select({ id: parts.id })
          .from(parts)
          .where(and(eq(parts.id, partId), eq(parts.pieceId, asset.pieceId)))
          .limit(1);
        if (!part) throw badRequest();
      }
    }

    const [updated] = await db.update(assets).set({ partId }).where(eq(assets.id, asset.id)).returning();
    return c.json(updated);
  });

  // Engrave a MusicXML asset into a full-score PDF + one PDF per voice.
  r.post("/assets/:id/derive", requireAuth, async (c) => {
    const db = c.get("db");
    const [asset] = await db.select().from(assets).where(eq(assets.id, c.req.param("id"))).limit(1);
    if (!asset) throw notFound();
    if (asset.kind !== "musicxml") throw badRequest();
    try {
      return c.json(await deriveNotation(db, asset), 201);
    } catch {
      throw new HttpError(422, "errors.notationFailed");
    }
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

/**
 * Render a MusicXML asset into a full-score PDF (piece-level) plus one PDF per
 * voice, each associated to a part (reused by name, or created). Re-running
 * first clears the previous derivation, so it's idempotent.
 */
async function deriveNotation(db: DB, xmlAsset: Asset): Promise<Asset[]> {
  const bytes = new Uint8Array(await Bun.file(absolutePath(xmlAsset.storagePath)).arrayBuffer());
  const xml = musicXmlText(bytes);
  const scoreParts = listParts(xml);

  // Clear any previous derivation from this MusicXML (files + rows).
  const prior = await db.select().from(assets).where(eq(assets.derivedFromAssetId, xmlAsset.id));
  for (const a of prior) await deleteFile(a.storagePath);
  if (prior.length) await db.delete(assets).where(eq(assets.derivedFromAssetId, xmlAsset.id));

  const base = xmlAsset.filename.replace(/\.[^.]+$/, "");
  const created: Asset[] = [];

  const insertPdf = async (bytes: Uint8Array, filename: string, partId: string | null) => {
    const stored = await storeBytes(xmlAsset.pieceId, bytes, ".pdf");
    const [a] = await db
      .insert(assets)
      .values({
        pieceId: xmlAsset.pieceId,
        partId,
        kind: "pdf",
        filename,
        storagePath: stored.storagePath,
        mime: "application/pdf",
        sizeBytes: stored.sizeBytes,
        originalSizeBytes: null,
        derivedFromAssetId: xmlAsset.id,
      })
      .returning();
    created.push(a!);
  };

  // Full score (piece-level).
  await insertPdf(await renderScorePdf(xml), `${base} (full).pdf`, null);

  // One PDF per voice, attached to a part reused by label or created.
  const existing = await db.select().from(parts).where(eq(parts.pieceId, xmlAsset.pieceId));
  let order = existing.reduce((m, p) => Math.max(m, p.sortOrder), -1);
  for (const sp of scoreParts) {
    let part = existing.find((p) => p.label.trim().toLowerCase() === sp.name.trim().toLowerCase());
    if (!part) {
      [part] = await db.insert(parts).values({ pieceId: xmlAsset.pieceId, label: sp.name, sortOrder: ++order }).returning();
      existing.push(part!);
    }
    await insertPdf(await renderScorePdf(extractPart(xml, sp.id)), `${sp.name}.pdf`, part!.id);
  }

  return created;
}
