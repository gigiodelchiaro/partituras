/** Asset helpers: stream URL + upload/delete against the auth-checked API. */
import { api } from "./client";
import type { Asset, AssetKind } from "@/types";

/** Same-origin URL the browser streams from (cookie auth, Range-enabled). */
export function assetUrl(id: string): string {
  return `/api/assets/${id}`;
}

export function uploadAsset(
  pieceId: string,
  input: { kind: AssetKind; file: File; partId?: string },
): Promise<Asset> {
  const form = new FormData();
  form.append("kind", input.kind);
  form.append("file", input.file);
  if (input.partId) form.append("partId", input.partId);
  return api.upload<Asset>(`/pieces/${pieceId}/assets`, form);
}

export const deleteAsset = (id: string) => api.del(`/assets/${id}`);

/** Human-readable file size. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
