/**
 * Test helpers: build a fresh in-memory database with the full schema applied,
 * plus small request/cookie/factory utilities for exercising the Hono app.
 */
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { join } from "node:path";
import type { Hono } from "hono";
import { createDb, type DB } from "../src/db/client.ts";
import { FTS_SQL, users, invites } from "../src/db/schema.ts";
import { hashPassword } from "../src/lib/password.ts";
import { SESSION_COOKIE } from "../src/lib/session.ts";
import { randomToken } from "../src/lib/tokens.ts";

const MIGRATIONS_FOLDER = join(import.meta.dir, "../drizzle");

export function makeTestDb(): DB {
  const db = createDb(":memory:");
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  db.$sqlite.exec(FTS_SQL);
  return db;
}

type ReqOpts = { method?: string; body?: unknown; cookie?: string; lang?: string };

/** Issue a request against the app, JSON-encoding the body when present. */
export function req(app: Hono<any>, path: string, opts: ReqOpts = {}): Promise<Response> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.cookie) headers["Cookie"] = opts.cookie;
  if (opts.lang) headers["Accept-Language"] = opts.lang;
  return Promise.resolve(
    app.request(path, {
      method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    }),
  );
}

/** Read a response body as JSON, typed loosely for terse test assertions. */
export function body(res: Response): Promise<any> {
  return res.json() as Promise<any>;
}

/** Extract the `name=value` session cookie from a response, if set. */
export function sessionCookie(res: Response): string | undefined {
  const raw = res.headers.get("set-cookie");
  if (!raw) return undefined;
  const match = raw.match(new RegExp(`${SESSION_COOKIE}=([^;]*)`));
  return match && match[1] ? `${SESSION_COOKIE}=${match[1]}` : undefined;
}

export async function makeUser(
  db: DB,
  opts: { email: string; password: string; role?: "admin" | "member"; name?: string },
) {
  const [u] = await db
    .insert(users)
    .values({
      email: opts.email.toLowerCase(),
      name: opts.name ?? "Test User",
      passwordHash: await hashPassword(opts.password),
      role: opts.role ?? "member",
    })
    .returning();
  return u!;
}

export async function makeInvite(
  db: DB,
  opts: { email?: string; role?: "admin" | "member"; expiresAt?: Date | null } = {},
) {
  const [i] = await db
    .insert(invites)
    .values({
      token: randomToken(12),
      email: opts.email?.toLowerCase(),
      role: opts.role ?? "member",
      expiresAt: opts.expiresAt ?? null,
    })
    .returning();
  return i!;
}

/** Log in and return a cookie string to authenticate subsequent requests. */
export async function loginAs(app: Hono<any>, email: string, password: string): Promise<string> {
  const res = await req(app, "/api/auth/login", { body: { email, password } });
  const cookie = sessionCookie(res);
  if (!cookie) throw new Error(`login failed for ${email}: ${res.status}`);
  return cookie;
}
