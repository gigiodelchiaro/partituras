/**
 * Piece domain helpers: tag synchronisation, detail loading (piece + parts +
 * tags + assets) and list/search. Keeps routes thin and the FTS index in sync.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "../db/client.ts";
import { pieces, parts, tags, pieceTags, assets, type Piece } from "../db/schema.ts";
import { syncPieceFts, searchPieceIds } from "./search.ts";

/** Replace a piece's tags with the given names (creating tags as needed). */
export async function syncTags(db: DB, pieceId: string, names: string[]): Promise<void> {
  const unique = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  await db.delete(pieceTags).where(eq(pieceTags.pieceId, pieceId));
  if (unique.length === 0) return;

  for (const name of unique) {
    await db.insert(tags).values({ name }).onConflictDoNothing();
  }
  const rows = await db.select().from(tags).where(inArray(tags.name, unique));
  if (rows.length) {
    await db.insert(pieceTags).values(rows.map((t) => ({ pieceId, tagId: t.id })));
  }
}

async function tagNames(db: DB, pieceId: string): Promise<string[]> {
  const rows = await db
    .select({ name: tags.name })
    .from(pieceTags)
    .innerJoin(tags, eq(pieceTags.tagId, tags.id))
    .where(eq(pieceTags.pieceId, pieceId));
  return rows.map((r) => r.name);
}

/** Full piece detail used by the piece page. Returns null if not found. */
export async function getPieceDetail(db: DB, id: string) {
  const [piece] = await db.select().from(pieces).where(eq(pieces.id, id)).limit(1);
  if (!piece) return null;
  const [partRows, tagRows, assetRows] = await Promise.all([
    db.select().from(parts).where(eq(parts.pieceId, id)).orderBy(parts.sortOrder),
    tagNames(db, id),
    db.select().from(assets).where(eq(assets.pieceId, id)).orderBy(assets.createdAt),
  ]);
  return { ...piece, parts: partRows, tags: tagRows, assets: assetRows };
}

export interface ListFilters {
  q?: string;
  tag?: string;
  ensemble?: string;
}

/** List pieces (summaries) with optional full-text query + tag/ensemble filters. */
export async function listPieces(db: DB, filters: ListFilters) {
  const conds = [];
  if (filters.ensemble) conds.push(eq(pieces.ensembleType, filters.ensemble as Piece["ensembleType"]));

  let matchedIds: string[] | null = null;
  if (filters.q?.trim()) {
    matchedIds = searchPieceIds(db, filters.q);
    if (matchedIds.length === 0) return [];
    conds.push(inArray(pieces.id, matchedIds));
  }

  if (filters.tag) {
    const tagged = await db
      .select({ pieceId: pieceTags.pieceId })
      .from(pieceTags)
      .innerJoin(tags, eq(pieceTags.tagId, tags.id))
      .where(eq(tags.name, filters.tag));
    const ids = tagged.map((r) => r.pieceId);
    if (ids.length === 0) return [];
    conds.push(inArray(pieces.id, ids));
  }

  const rows = await db
    .select()
    .from(pieces)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(pieces.createdAt));

  // Preserve FTS rank order when searching.
  const ordered = matchedIds
    ? [...rows].sort((a, b) => matchedIds!.indexOf(a.id) - matchedIds!.indexOf(b.id))
    : rows;

  // Attach tags + part counts in batch.
  const ids = ordered.map((p) => p.id);
  const tagRows = ids.length
    ? await db
        .select({ pieceId: pieceTags.pieceId, name: tags.name })
        .from(pieceTags)
        .innerJoin(tags, eq(pieceTags.tagId, tags.id))
        .where(inArray(pieceTags.pieceId, ids))
    : [];
  const partRows = ids.length
    ? await db.select({ id: parts.id, pieceId: parts.pieceId }).from(parts).where(inArray(parts.pieceId, ids))
    : [];

  const tagsByPiece = new Map<string, string[]>();
  for (const r of tagRows) (tagsByPiece.get(r.pieceId) ?? tagsByPiece.set(r.pieceId, []).get(r.pieceId)!).push(r.name);
  const partCount = new Map<string, number>();
  for (const r of partRows) partCount.set(r.pieceId, (partCount.get(r.pieceId) ?? 0) + 1);

  return ordered.map((p) => ({
    ...p,
    tags: tagsByPiece.get(p.id) ?? [],
    partCount: partCount.get(p.id) ?? 0,
  }));
}

/** Re-sync the FTS row after a create/update. */
export { syncPieceFts };
