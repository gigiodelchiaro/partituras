/** Shared Hono context typing: the per-request DB, locale, and (if any) user. */
import type { DB } from "./db/client.ts";
import type { User, Session } from "./db/schema.ts";
import type { Locale } from "./lib/i18n.ts";

export type Variables = {
  db: DB;
  locale: Locale;
  user?: User;
  session?: Session;
};

export type AppEnv = { Variables: Variables };

/** The user shape returned to clients (never includes the password hash). */
export type PublicUser = Pick<User, "id" | "email" | "name" | "role">;

export function toPublicUser(u: User): PublicUser {
  return { id: u.id, email: u.email, name: u.name, role: u.role };
}
