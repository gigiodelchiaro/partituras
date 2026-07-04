/**
 * Admin-only maintenance: storage stats + full-backup export/import.
 *
 * Import stages the restored data and exits the process; the supervisor
 * (docker compose `restart: unless-stopped`) brings it back, and
 * applyPendingImport() (db/client.ts) swaps the data in before the DB opens.
 */
import { Hono } from "hono";
import { z } from "zod";
import { rm } from "node:fs/promises";
import { dirname } from "node:path";
import { asc } from "drizzle-orm";
import type { AppEnv } from "../types.ts";
import { partAliases } from "../db/schema.ts";
import { requireAdmin } from "../middleware/auth.ts";
import { badRequest } from "../lib/errors.ts";
import { parse } from "../lib/validate.ts";
import { setAlias, deleteAlias } from "../lib/aliases.ts";
import { createBackupArchive, stageImport, storageStats } from "../lib/backup.ts";

const aliasSchema = z.object({
  alias: z.string().trim().min(1).max(80),
  canonical: z.string().trim().min(1).max(80),
});

function timestamp(): string {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, "");
}

export function adminRoutes() {
  const r = new Hono<AppEnv>();

  r.get("/storage", requireAdmin, async (c) => c.json(await storageStats(c.get("db"))));

  // --- Part-name aliases (canonical voices) ---
  r.get("/aliases", requireAdmin, async (c) =>
    c.json(await c.get("db").select().from(partAliases).orderBy(asc(partAliases.canonical), asc(partAliases.alias))),
  );
  r.put("/aliases", requireAdmin, async (c) => {
    const input = parse(aliasSchema, await c.req.json());
    await setAlias(c.get("db"), input.alias, input.canonical);
    return c.json({ alias: input.alias.trim().toLowerCase(), canonical: input.canonical.trim() }, 201);
  });
  r.delete("/aliases", requireAdmin, async (c) => {
    const alias = c.req.query("alias");
    if (!alias) throw badRequest();
    await deleteAlias(c.get("db"), alias);
    return c.body(null, 204);
  });

  r.get("/export", requireAdmin, async (c) => {
    const archive = await createBackupArchive(c.get("db"));
    // The archive lives in a temp dir; reap it after a generous streaming window.
    // unref so the timer never keeps the process (or a test runner) alive.
    setTimeout(() => void rm(dirname(archive), { recursive: true, force: true }).catch(() => {}), 60_000).unref();
    return new Response(Bun.file(archive), {
      headers: {
        "Content-Type": "application/gzip",
        "Content-Disposition": `attachment; filename="partituras-backup-${timestamp()}.tar.gz"`,
      },
    });
  });

  r.post("/import", requireAdmin, async (c) => {
    const form = await c.req.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw badRequest();

    try {
      await stageImport(new Uint8Array(await file.arrayBuffer()));
    } catch {
      throw badRequest("errors.invalidBackup");
    }

    // Restart so applyPendingImport() can swap the data in before the DB opens.
    setTimeout(() => process.exit(0), 300);
    return c.json({ restarting: true });
  });

  return r;
}
