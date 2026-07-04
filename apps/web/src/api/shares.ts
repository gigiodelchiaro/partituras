/** Share-link client: authenticated management + public view/unlock. */
import { api } from "./client";
import type { ShareLink, ShareTargetType, ShareViewResponse } from "@/types";

/** Pieces share at /pieces/:id/share, playlists at /playlists/:id/share. */
const base = (type: ShareTargetType, id: string) => `/${type === "playlist" ? "playlists" : "pieces"}/${id}`;

export const createShare = (type: ShareTargetType, id: string, input: { password?: string; expiresInDays?: number }) =>
  api.post<ShareLink>(`${base(type, id)}/share`, input);

export const listShares = (type: ShareTargetType, id: string) => api.get<ShareLink[]>(`${base(type, id)}/shares`);

export const revokeShare = (id: string) => api.del(`/shares/${id}`);

export const viewShare = (token: string) => api.get<ShareViewResponse>(`/share/${token}`);

export const unlockShare = (token: string, password: string) =>
  api.post<ShareViewResponse>(`/share/${token}`, { password });

/** Public asset URL scoped to a share token (cookie-gated if passworded). */
export const shareAssetUrl = (token: string, assetId: string) => `/api/share/${token}/assets/${assetId}`;
