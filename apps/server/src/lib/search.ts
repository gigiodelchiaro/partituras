/**
 * FTS5 search index maintenance + querying. The index is kept in sync from here
 * (not via DB triggers) so we can fold a piece's tag names into `tags_text`.
 */
import { eq } from "drizzle-orm";
import type { DB } from "../db/client.ts";
import { pieces, tags, pieceTags } from "../db/schema.ts";

/** Rebuild the FTS row for one piece (delete + insert), including its tags. */
export async function syncPieceFts(db: DB, pieceId: string): Promise<void> {
  const [piece] = await db.select().from(pieces).where(eq(pieces.id, pieceId)).limit(1);
  db.$sqlite.run("DELETE FROM pieces_fts WHERE piece_id = ?", [pieceId]);
  if (!piece) return;

  const tagRows = await db
    .select({ name: tags.name })
    .from(pieceTags)
    .innerJoin(tags, eq(pieceTags.tagId, tags.id))
    .where(eq(pieceTags.pieceId, pieceId));
  const tagsText = tagRows.map((t) => t.name).join(" ");

  db.$sqlite.run(
    `INSERT INTO pieces_fts (piece_id, title, composer, arranger, lyricist, description, lyrics, biblical_reference, tags_text)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      pieceId,
      // Fold alternative titles into the title field so a piece is found by any
      // of its names — no extra FTS column needed.
      [piece.title, piece.altTitles].filter(Boolean).join(" "),
      piece.composer ?? "",
      piece.arranger ?? "",
      piece.lyricist ?? "",
      piece.description ?? "",
      piece.lyrics ?? "",
      piece.biblicalReference ?? "",
      tagsText,
    ],
  );
}

export function removePieceFts(db: DB, pieceId: string): void {
  db.$sqlite.run("DELETE FROM pieces_fts WHERE piece_id = ?", [pieceId]);
}

/**
 * Turn a free-text query into a safe FTS5 MATCH expression doing AND-prefix
 * matching: `ave mar` → `"ave"* "mar"*`. Returns null if the query is empty.
 */
function toMatchQuery(q: string): string | null {
  const terms = q
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => `"${term.replace(/"/g, '""')}"*`);
  return terms.length ? terms.join(" ") : null;
}

/** Return piece ids matching `q`, best-rank first. Empty array if no query. */
export function searchPieceIds(db: DB, q: string): string[] {
  const match = toMatchQuery(q);
  if (!match) return [];
  const rows = db.$sqlite
    .query("SELECT piece_id FROM pieces_fts WHERE pieces_fts MATCH ? ORDER BY rank")
    .all(match) as { piece_id: string }[];
  return rows.map((r) => r.piece_id);
}
