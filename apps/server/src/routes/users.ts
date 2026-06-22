/** User listing (admin only). */
import { Hono } from "hono";
import { desc } from "drizzle-orm";
import type { AppEnv } from "../types.ts";
import { users } from "../db/schema.ts";
import { requireAdmin } from "../middleware/auth.ts";

export function userRoutes() {
  const r = new Hono<AppEnv>();
  r.get("/", requireAdmin, async (c) => {
    const rows = await c
      .get("db")
      .select({ id: users.id, email: users.email, name: users.name, role: users.role, createdAt: users.createdAt })
      .from(users)
      .orderBy(desc(users.createdAt));
    return c.json(rows);
  });
  return r;
}
