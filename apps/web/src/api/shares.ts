/** Share-link client: authenticated management + public view/unlock. */
import { api } from "./client";
import type { ShareLink, ShareViewResponse } from "@/types";

export const createShare = (pieceId: string, input: { password?: string; expiresInDays?: number }) =>
  api.post<ShareLink>(`/pieces/${pieceId}/share`, input);

export const listShares = (pieceId: string) => api.get<ShareLink[]>(`/pieces/${pieceId}/shares`);

export const revokeShare = (id: string) => api.del(`/shares/${id}`);

export const viewShare = (token: string) => api.get<ShareViewResponse>(`/share/${token}`);

export const unlockShare = (token: string, password: string) =>
  api.post<ShareViewResponse>(`/share/${token}`, { password });

/** Public asset URL scoped to a share token (cookie-gated if passworded). */
export const shareAssetUrl = (token: string, assetId: string) => `/api/share/${token}/assets/${assetId}`;
