/** Invite management (admin only): create, list, revoke. */
import { Hono } from "hono";
import { desc, eq } from "drizzle-orm";
import type { AppEnv } from "../types.ts";
import { invites } from "../db/schema.ts";
import { parse } from "../lib/validate.ts";
import { createInviteSchema } from "../validators/auth.ts";
import { requireAdmin } from "../middleware/auth.ts";
import { randomToken } from "../lib/tokens.ts";
import { config } from "../lib/config.ts";
import { notFound } from "../lib/errors.ts";

const inviteLink = (token: string) => `${config.appOrigin}/register?token=${token}`;

export function inviteRoutes() {
  const r = new Hono<AppEnv>();
  r.use("*", requireAdmin);

  r.post("/", async (c) => {
    const input = parse(createInviteSchema, await c.req.json());
    const db = c.get("db");
    const expiresAt = input.expiresInDays
      ? new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000)
      : null;
    const [invite] = await db
      .insert(invites)
      .values({
        token: randomToken(24),
        email: input.email?.trim().toLowerCase(),
        role: input.role,
        expiresAt,
        createdBy: c.get("user")!.id,
      })
      .returning();
    return c.json({ ...invite, link: inviteLink(invite!.token) }, 201);
  });

  r.get("/", async (c) => {
    const db = c.get("db");
    const rows = await db.select().from(invites).orderBy(desc(invites.createdAt));
    return c.json(rows.map((i) => ({ ...i, link: inviteLink(i.token) })));
  });

  r.delete("/:id", async (c) => {
    const db = c.get("db");
    const [deleted] = await db.delete(invites).where(eq(invites.id, c.req.param("id"))).returning();
    if (!deleted) throw notFound();
    return c.body(null, 204);
  });

  return r;
}
