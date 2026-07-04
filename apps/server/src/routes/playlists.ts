/** Playlist CRUD + ordered membership. All routes require authentication. */
import { Hono } from "hono";
import { and, eq, max } from "drizzle-orm";
import type { AppEnv } from "../types.ts";
import { playlists, playlistItems, pieces, shareLinks } from "../db/schema.ts";
import { parse } from "../lib/validate.ts";
import { playlistCreateSchema, playlistUpdateSchema, addItemSchema, reorderSchema } from "../validators/playlists.ts";
import { requireAuth } from "../middleware/auth.ts";
import { notFound } from "../lib/errors.ts";
import { listPlaylists, getPlaylistDetail } from "../lib/playlists.ts";

export function playlistRoutes() {
  const r = new Hono<AppEnv>();
  r.use("*", requireAuth);

  r.get("/", async (c) => c.json(await listPlaylists(c.get("db"), c.req.query("pieceId"))));

  r.get("/:id", async (c) => {
    const detail = await getPlaylistDetail(c.get("db"), c.req.param("id"));
    if (!detail) throw notFound();
    return c.json(detail);
  });

  r.post("/", async (c) => {
    const input = parse(playlistCreateSchema, await c.req.json());
    const db = c.get("db");
    const [playlist] = await db
      .insert(playlists)
      .values({ title: input.title, description: input.description || null, createdBy: c.get("user")!.id })
      .returning();
    return c.json(await getPlaylistDetail(db, playlist!.id), 201);
  });

  r.patch("/:id", async (c) => {
    const id = c.req.param("id");
    const input = parse(playlistUpdateSchema, await c.req.json());
    const db = c.get("db");
    const [existing] = await db.select({ id: playlists.id }).from(playlists).where(eq(playlists.id, id)).limit(1);
    if (!existing) throw notFound();
    await db
      .update(playlists)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(playlists.id, id));
    return c.json(await getPlaylistDetail(db, id));
  });

  r.delete("/:id", async (c) => {
    const db = c.get("db");
    const id = c.req.param("id");
    const [deleted] = await db.delete(playlists).where(eq(playlists.id, id)).returning({ id: playlists.id });
    if (!deleted) throw notFound();
    // Items cascade via FK; share links are polymorphic (no FK) so drop them here.
    await db.delete(shareLinks).where(and(eq(shareLinks.targetType, "playlist"), eq(shareLinks.targetId, id)));
    return c.body(null, 204);
  });

  // Append a piece (after the current last item).
  r.post("/:id/items", async (c) => {
    const playlistId = c.req.param("id");
    const { pieceId } = parse(addItemSchema, await c.req.json());
    const db = c.get("db");

    const [playlist] = await db.select({ id: playlists.id }).from(playlists).where(eq(playlists.id, playlistId)).limit(1);
    if (!playlist) throw notFound();
    const [piece] = await db.select({ id: pieces.id }).from(pieces).where(eq(pieces.id, pieceId)).limit(1);
    if (!piece) throw notFound();

    // Adding the same piece twice would silently create a duplicate row; no-op instead.
    const [dup] = await db
      .select({ id: playlistItems.id })
      .from(playlistItems)
      .where(and(eq(playlistItems.playlistId, playlistId), eq(playlistItems.pieceId, pieceId)))
      .limit(1);
    if (dup) return c.json(await getPlaylistDetail(db, playlistId), 201);

    const orderRows = await db
      .select({ maxOrder: max(playlistItems.sortOrder) })
      .from(playlistItems)
      .where(eq(playlistItems.playlistId, playlistId));
    const nextOrder = (orderRows[0]?.maxOrder ?? -1) + 1;
    await db.insert(playlistItems).values({ playlistId, pieceId, sortOrder: nextOrder });
    return c.json(await getPlaylistDetail(db, playlistId), 201);
  });

  r.delete("/:id/items/:itemId", async (c) => {
    const db = c.get("db");
    const playlistId = c.req.param("id");
    const [deleted] = await db
      .delete(playlistItems)
      .where(and(eq(playlistItems.id, c.req.param("itemId")), eq(playlistItems.playlistId, playlistId)))
      .returning({ id: playlistItems.id });
    if (!deleted) throw notFound();
    return c.json(await getPlaylistDetail(db, playlistId));
  });

  // Reorder: assign sort_order by the given item-id sequence.
  r.post("/:id/reorder", async (c) => {
    const db = c.get("db");
    const playlistId = c.req.param("id");
    const { itemIds } = parse(reorderSchema, await c.req.json());
    for (let i = 0; i < itemIds.length; i++) {
      await db
        .update(playlistItems)
        .set({ sortOrder: i })
        .where(and(eq(playlistItems.id, itemIds[i]!), eq(playlistItems.playlistId, playlistId)));
    }
    return c.json(await getPlaylistDetail(db, playlistId));
  });

  return r;
}
