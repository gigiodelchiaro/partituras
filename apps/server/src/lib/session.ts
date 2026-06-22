/**
 * Cookie-backed sessions. A session is a random opaque token stored as a row;
 * the cookie carries only that token. Includes sliding expiry on validation.
 */
import { eq } from "drizzle-orm";
import { setCookie, deleteCookie } from "hono/cookie";
import type { Context } from "hono";
import type { DB } from "../db/client.ts";
import { sessions, users, type Session, type User } from "../db/schema.ts";
import { randomToken } from "./tokens.ts";
import { config } from "./config.ts";

export const SESSION_COOKIE = "partituras_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const RENEW_THRESHOLD_MS = 15 * 24 * 60 * 60 * 1000; // renew when < 15 days left

export async function createSession(db: DB, userId: string): Promise<Session> {
  const id = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const [row] = await db.insert(sessions).values({ id, userId, expiresAt }).returning();
  return row!;
}

/** Returns the session + its user, deleting it if expired. */
export async function validateSession(
  db: DB,
  id: string,
): Promise<{ session: Session; user: User } | null> {
  const [row] = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.id, id))
    .limit(1);
  if (!row) return null;

  if (row.session.expiresAt.getTime() <= Date.now()) {
    await db.delete(sessions).where(eq(sessions.id, id));
    return null;
  }

  // Sliding expiry: extend if the session is past the renewal threshold.
  if (row.session.expiresAt.getTime() - Date.now() < RENEW_THRESHOLD_MS) {
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await db.update(sessions).set({ expiresAt }).where(eq(sessions.id, id));
    row.session.expiresAt = expiresAt;
  }
  return row;
}

export async function deleteSession(db: DB, id: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, id));
}

export function setSessionCookie(c: Context, session: Session): void {
  setCookie(c, SESSION_COOKIE, session.id, {
    httpOnly: true,
    sameSite: "Lax",
    secure: config.isProd,
    path: "/",
    expires: session.expiresAt,
  });
}

export function clearSessionCookie(c: Context): void {
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}
