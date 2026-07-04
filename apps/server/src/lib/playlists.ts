/**
 * Playlist domain helpers: list (with piece counts) and detail loading (the
 * playlist plus its pieces, in order, each as a full piece detail so the share
 * view can render their assets).
 */
import { desc, eq, sql } from "drizzle-orm";
import type { DB } from "../db/client.ts";
import { playlists, playlistItems } from "../db/schema.ts";
import { getPieceDetail } from "./pieces.ts";

/**
 * Playlists newest-first, each with how many pieces it holds. When `forPieceId`
 * is given, each row also reports `containsPiece` so the add-to-playlist UI can
 * mark playlists that already hold that piece.
 */
export async function listPlaylists(db: DB, forPieceId?: string) {
  const rows = await db.select().from(playlists).orderBy(desc(playlists.createdAt));
  const counts = await db
    .select({ playlistId: playlistItems.playlistId, count: sql<number>`count(*)` })
    .from(playlistItems)
    .groupBy(playlistItems.playlistId);
  const byId = new Map(counts.map((c) => [c.playlistId, c.count]));

  const containing = forPieceId
    ? new Set(
        (
          await db
            .select({ playlistId: playlistItems.playlistId })
            .from(playlistItems)
            .where(eq(playlistItems.pieceId, forPieceId))
        ).map((r) => r.playlistId),
      )
    : null;

  return rows.map((p) => ({
    ...p,
    pieceCount: byId.get(p.id) ?? 0,
    ...(containing ? { containsPiece: containing.has(p.id) } : {}),
  }));
}

/**
 * Full playlist detail: the playlist + its pieces in sort order, each piece
 * carrying its `itemId` (the playlist_items row) for remove/reorder. Returns
 * null if the playlist doesn't exist.
 *
 * ponytail: one getPieceDetail per item (N+1). Playlists are small (a Mass, a
 * concert set) — batch the piece loads if they ever grow large.
 */
export async function getPlaylistDetail(db: DB, id: string) {
  const [playlist] = await db.select().from(playlists).where(eq(playlists.id, id)).limit(1);
  if (!playlist) return null;
  const items = await db
    .select()
    .from(playlistItems)
    .where(eq(playlistItems.playlistId, id))
    .orderBy(playlistItems.sortOrder);

  const pieces = [];
  for (const it of items) {
    const detail = await getPieceDetail(db, it.pieceId);
    if (detail) pieces.push({ ...detail, itemId: it.id });
  }
  return { ...playlist, pieces };
}
