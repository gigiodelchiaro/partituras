/** Asset helpers: stream URL + upload/delete against the auth-checked API. */
import { api, uploadWithProgress } from "./client";
import type { Asset, AssetKind } from "@/types";

/** Same-origin URL the browser streams from (cookie auth, Range-enabled). */
export function assetUrl(id: string): string {
  return `/api/assets/${id}`;
}

export function uploadAsset(
  pieceId: string,
  input: { kind: AssetKind; file: File; partId?: string },
  onProgress?: (pct: number) => void,
): Promise<Asset> {
  const form = new FormData();
  form.append("kind", input.kind);
  form.append("file", input.file);
  if (input.partId) form.append("partId", input.partId);
  return uploadWithProgress<Asset>(`/pieces/${pieceId}/assets`, form, onProgress);
}

/** Reassign an asset to a part: an existing id, null to unbind, or a new label. */
export const updateAsset = (id: string, input: { partId?: string | null; newPartLabel?: string }) =>
  api.patch<Asset>(`/assets/${id}`, input);

export const deleteAsset = (id: string) => api.del(`/assets/${id}`);

/** Engrave a MusicXML asset into a full-score PDF + one PDF per voice (server-side). */
export const deriveNotation = (id: string) => api.post<Asset[]>(`/assets/${id}/derive`);

/** Infer the asset kind from a file's extension (drives the single upload control). */
export function kindForFile(name: string): AssetKind {
  const ext = name.slice(name.lastIndexOf(".")).toLowerCase();
  if (ext === ".pdf") return "pdf";
  if ([".xml", ".musicxml", ".mxl"].includes(ext)) return "musicxml";
  if ([".mp3", ".m4a", ".aac", ".wav", ".ogg", ".oga", ".opus", ".webm", ".flac"].includes(ext)) return "audio";
  return "other";
}

/** Human-readable file size. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
