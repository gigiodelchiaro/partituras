/** Admin client: invite management + user listing. */
import { api } from "./client";
import type { Invite } from "@/types";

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
