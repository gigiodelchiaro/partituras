/** Part update/delete (creation lives under /pieces/:id/parts). Auth required. */
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import type { AppEnv } from "../types.ts";
import { parts } from "../db/schema.ts";
import { parse } from "../lib/validate.ts";
import { partUpdateSchema } from "../validators/pieces.ts";
import { requireAuth } from "../middleware/auth.ts";
import { notFound } from "../lib/errors.ts";

export function partRoutes() {
  const r = new Hono<AppEnv>();
  r.use("*", requireAuth);

  r.patch("/:id", async (c) => {
    const input = parse(partUpdateSchema, await c.req.json());
    const db = c.get("db");
    const [updated] = await db
      .update(parts)
      .set({
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      })
      .where(eq(parts.id, c.req.param("id")))
      .returning();
    if (!updated) throw notFound();
    return c.json(updated);
  });

  r.delete("/:id", async (c) => {
    const db = c.get("db");
    const [deleted] = await db.delete(parts).where(eq(parts.id, c.req.param("id"))).returning({ id: parts.id });
    if (!deleted) throw notFound();
    return c.body(null, 204);
  });

  return r;
}
