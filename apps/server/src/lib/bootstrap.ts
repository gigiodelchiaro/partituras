/**
 * First-run bootstrap: if there are no users yet, create the initial admin from
 * ADMIN_* env vars so the operator can log in before any invites exist. Idempotent.
 */
import { sql } from "drizzle-orm";
import type { DB } from "../db/client.ts";
import { users } from "../db/schema.ts";
import { hashPassword } from "./password.ts";
import { config } from "./config.ts";

export async function ensureFirstAdmin(db: DB): Promise<void> {
  const rows = await db.select({ count: sql<number>`count(*)` }).from(users);
  if ((rows[0]?.count ?? 0) > 0) return;

  const { email, password, name } = config.admin;
  if (!email || !password) {
    console.warn("No users and ADMIN_EMAIL/ADMIN_PASSWORD unset — skipping admin bootstrap.");
    return;
  }

  await db.insert(users).values({
    email: email.trim().toLowerCase(),
    name,
    passwordHash: await hashPassword(password),
    role: "admin",
  });
  console.log(`Created first admin: ${email}`);
}
