/**
 * Piece domain helpers: tag synchronisation, detail loading (piece + parts +
 * tags + assets) and list/search. Keeps routes thin and the FTS index in sync.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { DB } from "../db/client.ts";
import { pieces, parts, tags, pieceTags, assets, type Piece } from "../db/schema.ts";
import { syncPieceFts, searchPieceIds } from "./search.ts";
import { aliasMap, canonicalOf } from "./aliases.ts";

/** Delete tags no piece references any more, so the tag set stays "live". */
export async function pruneOrphanTags(db: DB): Promise<void> {
  await db.run(sql`DELETE FROM ${tags} WHERE id NOT IN (SELECT ${pieceTags.tagId} FROM ${pieceTags})`);
}

/**
 * Replace a piece's tags with the given names (creating tags as needed), then
 * prune any tag left unreferenced — including when the last tag is removed.
 */
export async function syncTags(db: DB, pieceId: string, names: string[]): Promise<void> {
  const unique = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  await db.delete(pieceTags).where(eq(pieceTags.pieceId, pieceId));

  if (unique.length) {
    for (const name of unique) {
      await db.insert(tags).values({ name }).onConflictDoNothing();
    }
    const rows = await db.select().from(tags).where(inArray(tags.name, unique));
    if (rows.length) {
      await db.insert(pieceTags).values(rows.map((t) => ({ pieceId, tagId: t.id })));
    }
  }

  await pruneOrphanTags(db);
}

/** Distinct, sorted tag names currently in use, with how many pieces use each. */
export async function listTags(db: DB): Promise<{ name: string; count: number }[]> {
  return db
    .select({ name: tags.name, count: sql<number>`count(${pieceTags.pieceId})` })
    .from(tags)
    .innerJoin(pieceTags, eq(pieceTags.tagId, tags.id))
    .groupBy(tags.id)
    .orderBy(desc(sql`count(${pieceTags.pieceId})`), tags.name);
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
  const [partRows, tagRows, assetRows, aliases] = await Promise.all([
    db.select().from(parts).where(eq(parts.pieceId, id)).orderBy(parts.sortOrder),
    tagNames(db, id),
    db.select().from(assets).where(eq(assets.pieceId, id)).orderBy(assets.createdAt),
    aliasMap(db),
  ]);
  // Each part carries its canonical voice (its own label when no alias is set).
  const partsWithCanonical = partRows.map((p) => ({ ...p, canonical: canonicalOf(aliases, p.label) }));
  return { ...piece, parts: partsWithCanonical, tags: tagRows, assets: assetRows };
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
    ? await db.select({ pieceId: parts.pieceId, label: parts.label }).from(parts).where(inArray(parts.pieceId, ids))
    : [];
  const assetRows = ids.length
    ? await db.selectDistinct({ pieceId: assets.pieceId, kind: assets.kind }).from(assets).where(inArray(assets.pieceId, ids))
    : [];
  const aliases = await aliasMap(db);

  const tagsByPiece = new Map<string, string[]>();
  for (const r of tagRows) (tagsByPiece.get(r.pieceId) ?? tagsByPiece.set(r.pieceId, []).get(r.pieceId)!).push(r.name);
  const partCount = new Map<string, number>();
  // Distinct canonical voices per piece — powers the library's voice filter.
  const voicesByPiece = new Map<string, Set<string>>();
  for (const r of partRows) {
    partCount.set(r.pieceId, (partCount.get(r.pieceId) ?? 0) + 1);
    (voicesByPiece.get(r.pieceId) ?? voicesByPiece.set(r.pieceId, new Set()).get(r.pieceId)!).add(canonicalOf(aliases, r.label));
  }
  const kindsByPiece = new Map<string, Set<string>>();
  for (const r of assetRows) (kindsByPiece.get(r.pieceId) ?? kindsByPiece.set(r.pieceId, new Set()).get(r.pieceId)!).add(r.kind);

  return ordered.map((p) => ({
    ...p,
    tags: tagsByPiece.get(p.id) ?? [],
    partCount: partCount.get(p.id) ?? 0,
    voices: [...(voicesByPiece.get(p.id) ?? [])].sort((a, b) => a.localeCompare(b)),
    assetKinds: [...(kindsByPiece.get(p.id) ?? [])],
  }));
}

/** Re-sync the FTS row after a create/update. */
export { syncPieceFts };
