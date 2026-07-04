/** Piece CRUD + nested part creation. All routes require authentication. */
import { Hono } from "hono";
import { and, eq, max } from "drizzle-orm";
import type { AppEnv } from "../types.ts";
import { pieces, parts, shareLinks } from "../db/schema.ts";
import { parse } from "../lib/validate.ts";
import { pieceCreateSchema, pieceUpdateSchema, partCreateSchema } from "../validators/pieces.ts";
import { requireAuth } from "../middleware/auth.ts";
import { notFound } from "../lib/errors.ts";
import { presetFor } from "../lib/ensembles.ts";
import { getPieceDetail, listPieces, syncTags, syncPieceFts, pruneOrphanTags } from "../lib/pieces.ts";
import { removePieceFts } from "../lib/search.ts";
import { deletePieceFiles } from "../lib/storage.ts";

const emptyToNull = (v?: string) => (v && v.length ? v : null);

export function pieceRoutes() {
  const r = new Hono<AppEnv>();
  r.use("*", requireAuth);

  r.get("/", async (c) => {
    const { q, tag, ensemble } = c.req.query();
    return c.json(await listPieces(c.get("db"), { q, tag, ensemble }));
  });

  r.get("/:id", async (c) => {
    const detail = await getPieceDetail(c.get("db"), c.req.param("id"));
    if (!detail) throw notFound();
    return c.json(detail);
  });

  r.post("/", async (c) => {
    const input = parse(pieceCreateSchema, await c.req.json());
    const db = c.get("db");

    const [piece] = await db
      .insert(pieces)
      .values({
        title: input.title,
        composer: emptyToNull(input.composer),
        arranger: emptyToNull(input.arranger),
        lyricist: emptyToNull(input.lyricist),
        language: emptyToNull(input.language),
        ensembleType: input.ensembleType,
        description: emptyToNull(input.description),
        altTitles: emptyToNull(input.altTitles),
        lyrics: emptyToNull(input.lyrics),
        biblicalReference: emptyToNull(input.biblicalReference),
        youtubeUrl: emptyToNull(input.youtubeUrl),
        createdBy: c.get("user")!.id,
      })
      .returning();

    // Use provided parts, or fall back to the ensemble preset's defaults.
    const labels = input.parts?.length
      ? input.parts.map((p, i) => ({ label: p.label, sortOrder: p.sortOrder ?? i }))
      : presetFor(input.ensembleType).defaultParts.map((label, i) => ({ label, sortOrder: i }));
    if (labels.length) {
      await db.insert(parts).values(labels.map((l) => ({ pieceId: piece!.id, ...l })));
    }

    if (input.tags?.length) await syncTags(db, piece!.id, input.tags);
    await syncPieceFts(db, piece!.id);
    return c.json(await getPieceDetail(db, piece!.id), 201);
  });

  r.patch("/:id", async (c) => {
    const id = c.req.param("id");
    const input = parse(pieceUpdateSchema, await c.req.json());
    const db = c.get("db");

    const [existing] = await db.select({ id: pieces.id }).from(pieces).where(eq(pieces.id, id)).limit(1);
    if (!existing) throw notFound();

    await db
      .update(pieces)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.composer !== undefined ? { composer: emptyToNull(input.composer) } : {}),
        ...(input.arranger !== undefined ? { arranger: emptyToNull(input.arranger) } : {}),
        ...(input.lyricist !== undefined ? { lyricist: emptyToNull(input.lyricist) } : {}),
        ...(input.language !== undefined ? { language: emptyToNull(input.language) } : {}),
        ...(input.ensembleType !== undefined ? { ensembleType: input.ensembleType } : {}),
        ...(input.description !== undefined ? { description: emptyToNull(input.description) } : {}),
        ...(input.altTitles !== undefined ? { altTitles: emptyToNull(input.altTitles) } : {}),
        ...(input.lyrics !== undefined ? { lyrics: emptyToNull(input.lyrics) } : {}),
        ...(input.biblicalReference !== undefined ? { biblicalReference: emptyToNull(input.biblicalReference) } : {}),
        ...(input.youtubeUrl !== undefined ? { youtubeUrl: emptyToNull(input.youtubeUrl) } : {}),
        updatedAt: new Date(),
      })
      .where(eq(pieces.id, id));

    if (input.tags !== undefined) await syncTags(db, id, input.tags);
    await syncPieceFts(db, id);
    return c.json(await getPieceDetail(db, id));
  });

  r.delete("/:id", async (c) => {
    const db = c.get("db");
    const id = c.req.param("id");
    const [deleted] = await db.delete(pieces).where(eq(pieces.id, id)).returning({ id: pieces.id });
    if (!deleted) throw notFound();
    removePieceFts(db, deleted.id);
    // The piece_tags + playlist_items rows cascade away; share links are
    // polymorphic (no FK), so drop this piece's shares explicitly.
    await db.delete(shareLinks).where(and(eq(shareLinks.targetType, "piece"), eq(shareLinks.targetId, deleted.id)));
    // Drop any tag left unreferenced.
    await pruneOrphanTags(db);
    // Row cascade removes asset records; remove the files + piece dir from disk too.
    await deletePieceFiles(deleted.id);
    return c.body(null, 204);
  });

  // Add a part to an existing piece (appended after the current last part).
  r.post("/:id/parts", async (c) => {
    const pieceId = c.req.param("id");
    const input = parse(partCreateSchema, await c.req.json());
    const db = c.get("db");

    const [piece] = await db.select({ id: pieces.id }).from(pieces).where(eq(pieces.id, pieceId)).limit(1);
    if (!piece) throw notFound();

    const orderRows = await db
      .select({ maxOrder: max(parts.sortOrder) })
      .from(parts)
      .where(eq(parts.pieceId, pieceId));
    const nextOrder = (orderRows[0]?.maxOrder ?? -1) + 1;
    const [part] = await db
      .insert(parts)
      .values({ pieceId, label: input.label, sortOrder: input.sortOrder ?? nextOrder })
      .returning();
    return c.json(part, 201);
  });

  return r;
}
