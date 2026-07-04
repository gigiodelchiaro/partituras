/** Playlist client: CRUD + ordered membership. */
import { api } from "./client";
import type { PlaylistSummary, PlaylistDetail, PlaylistInput } from "@/types";

/** Pass `forPieceId` to also get `containsPiece` per playlist. */
export const listPlaylists = (forPieceId?: string) =>
  api.get<PlaylistSummary[]>(`/playlists${forPieceId ? `?pieceId=${encodeURIComponent(forPieceId)}` : ""}`);
export const getPlaylist = (id: string) => api.get<PlaylistDetail>(`/playlists/${id}`);
export const createPlaylist = (input: PlaylistInput) => api.post<PlaylistDetail>("/playlists", input);
export const updatePlaylist = (id: string, input: Partial<PlaylistInput>) =>
  api.patch<PlaylistDetail>(`/playlists/${id}`, input);
export const deletePlaylist = (id: string) => api.del(`/playlists/${id}`);

export const addPlaylistItem = (id: string, pieceId: string) =>
  api.post<PlaylistDetail>(`/playlists/${id}/items`, { pieceId });
export const removePlaylistItem = (id: string, itemId: string) =>
  api.del<PlaylistDetail>(`/playlists/${id}/items/${itemId}`);
export const reorderPlaylist = (id: string, itemIds: string[]) =>
  api.post<PlaylistDetail>(`/playlists/${id}/reorder`, { itemIds });
