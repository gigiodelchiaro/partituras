/** Authentication routes: register (invite-gated), login, logout, me. */
import { Hono } from "hono";
import { and, eq, isNull, or, gt } from "drizzle-orm";
import type { AppEnv } from "../types.ts";
import { toPublicUser } from "../types.ts";
import { users, invites } from "../db/schema.ts";
import { parse } from "../lib/validate.ts";
import { registerSchema, loginSchema } from "../validators/auth.ts";
import { hashPassword, verifyPassword } from "../lib/password.ts";
import { createSession, deleteSession, setSessionCookie, clearSessionCookie } from "../lib/session.ts";
import { requireAuth } from "../middleware/auth.ts";
import { HttpError } from "../lib/errors.ts";
import { t } from "../lib/i18n.ts";

const norm = (email: string) => email.trim().toLowerCase();

export function authRoutes() {
  const r = new Hono<AppEnv>();

  r.post("/register", async (c) => {
    const input = parse(registerSchema, await c.req.json());
    const db = c.get("db");
    const email = norm(input.email);

    // Validate the invite: must exist, be unused, and not expired.
    const now = new Date();
    const [invite] = await db
      .select()
      .from(invites)
      .where(
        and(
          eq(invites.token, input.token),
          isNull(invites.usedAt),
          or(isNull(invites.expiresAt), gt(invites.expiresAt, now)),
        ),
      )
      .limit(1);
    if (!invite) throw new HttpError(400, "errors.invalidInvite");
    // If the invite is email-bound, the registrant must use that address.
    if (invite.email && norm(invite.email) !== email) throw new HttpError(400, "errors.invalidInvite");

    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing) throw new HttpError(409, "errors.emailTaken");

    const passwordHash = await hashPassword(input.password);
    const [user] = await db
      .insert(users)
      .values({ email, name: input.name.trim(), passwordHash, role: invite.role })
      .returning();

    await db.update(invites).set({ usedAt: now }).where(eq(invites.id, invite.id));

    const session = await createSession(db, user!.id);
    setSessionCookie(c, session);
    return c.json(toPublicUser(user!), 201);
  });

  r.post("/login", async (c) => {
    const input = parse(loginSchema, await c.req.json());
    const db = c.get("db");
    const [user] = await db.select().from(users).where(eq(users.email, norm(input.email))).limit(1);

    // Verify even when the user is missing would be ideal for timing; argon2 is
    // slow enough that we keep it simple and just reject.
    if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
      throw new HttpError(401, "errors.invalidCredentials");
    }

    const session = await createSession(db, user.id);
    setSessionCookie(c, session);
    return c.json(toPublicUser(user));
  });

  r.post("/logout", async (c) => {
    const session = c.get("session");
    if (session) {
      await deleteSession(c.get("db"), session.id);
      clearSessionCookie(c);
    }
    return c.json({ ok: true, message: t(c.get("locale"), "ok.loggedOut") });
  });

  r.get("/me", requireAuth, (c) => c.json(toPublicUser(c.get("user")!)));

  return r;
}
