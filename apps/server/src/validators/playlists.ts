import { z } from "zod";

export const playlistCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
});

export const playlistUpdateSchema = playlistCreateSchema.partial();

export const addItemSchema = z.object({ pieceId: z.string().min(1) });

/** New order, as the full list of playlist_item ids. Items not listed keep their place after these. */
export const reorderSchema = z.object({ itemIds: z.array(z.string().min(1)).max(500) });

export type PlaylistCreateInput = z.infer<typeof playlistCreateSchema>;
export type PlaylistUpdateInput = z.infer<typeof playlistUpdateSchema>;
