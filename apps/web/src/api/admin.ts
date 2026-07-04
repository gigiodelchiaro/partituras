/** Admin client: invite management + user listing. */
import { api } from "./client";
import type { Invite, AssetKind } from "@/types";

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: "admin" | "member";
  createdAt: string;
}

export const listInvites = () => api.get<Invite[]>("/invites");
export const createInvite = (input: { email?: string; role: "admin" | "member"; expiresInDays?: number }) =>
  api.post<Invite>("/invites", input);
export const deleteInvite = (id: string) => api.del(`/invites/${id}`);
export const listUsers = () => api.get<AdminUser[]>("/users");

export interface StorageStats {
  dbBytes: number;
  uploadsBytes: number;
  pieceCount: number;
  assetCount: number;
  byKind: { kind: AssetKind; count: number; bytes: number }[];
  largestPieces: { id: string; title: string; bytes: number; assetCount: number }[];
}

export const getStorage = () => api.get<StorageStats>("/admin/storage");

// --- Part-name aliases (canonical voices) ---
export interface PartAlias {
  alias: string;
  canonical: string;
}
export const listAliases = () => api.get<PartAlias[]>("/admin/aliases");
export const saveAlias = (input: PartAlias) => api.put<PartAlias>("/admin/aliases", input);
export const removeAlias = (alias: string) => api.del(`/admin/aliases?alias=${encodeURIComponent(alias)}`);

/** Same-origin URL the browser downloads the backup from (cookie-authenticated). */
export const exportUrl = "/api/admin/export";

export function importDatabase(file: File) {
  const form = new FormData();
  form.append("file", file);
  return api.upload<{ restarting: boolean }>("/admin/import", form);
}
