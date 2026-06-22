/**
 * Bun runtime entrypoint. Runs migrations + first-admin bootstrap, then serves
 * both the JSON API and — in production — the built Vue SPA from a single port.
 * Keep Bun-specific imports here so `app.ts` stays runtime-agnostic for tests.
 */
import { existsSync } from "node:fs";
import { join, normalize } from "node:path";
import { createApp } from "./app.ts";
import { config } from "./lib/config.ts";
import { runMigrations } from "./db/migrate.ts";
import { ensureFirstAdmin } from "./lib/bootstrap.ts";
import { db } from "./db/client.ts";

runMigrations();
await ensureFirstAdmin(db);

const app = createApp();

// In production, serve the built SPA from a single port with a history-mode
// fallback. Served via Bun.file (absolute paths) rather than hono/bun's
// serveStatic, which resolves relative to cwd.
const webDist = join(import.meta.dir, "../../web/dist");
if (existsSync(webDist)) {
  const indexHtml = join(webDist, "index.html");
  app.get("*", async (c) => {
    if (c.req.path.startsWith("/api")) return c.notFound();
    // Resolve within webDist and guard against path traversal. Skip the dist
    // root itself ("/" resolves to the directory) so it falls back to index.html.
    const candidate = normalize(join(webDist, c.req.path));
    if (candidate !== webDist && candidate.startsWith(webDist + "/")) {
      const file = Bun.file(candidate);
      if (await file.exists()) return new Response(file);
    }
    return new Response(Bun.file(indexHtml), { headers: { "Content-Type": "text/html" } });
  });
}

console.log(`Partituras API listening on http://localhost:${config.port}`);

export default {
  port: config.port,
  fetch: app.fetch,
  maxRequestBodySize: config.maxUploadBytes + 1024 * 1024,
};
