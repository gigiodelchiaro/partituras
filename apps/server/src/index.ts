/**
 * Bun runtime entrypoint. Runs migrations + first-admin bootstrap, then serves
 * both the JSON API and — in production — the built Vue SPA from a single port.
 * Keep Bun-specific imports here so `app.ts` stays runtime-agnostic for tests.
 */
import { serveStatic } from "hono/bun";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "./app.ts";
import { config } from "./lib/config.ts";
import { runMigrations } from "./db/migrate.ts";
import { ensureFirstAdmin } from "./lib/bootstrap.ts";
import { db } from "./db/client.ts";

runMigrations();
await ensureFirstAdmin(db);

const app = createApp();

// In production, serve the built SPA and fall back to index.html for client routes.
const webDist = join(import.meta.dir, "../../web/dist");
if (existsSync(webDist)) {
  app.use("/assets/*", serveStatic({ root: webDist }));
  app.get("*", serveStatic({ path: join(webDist, "index.html") }));
}

console.log(`Partituras API listening on http://localhost:${config.port}`);

export default {
  port: config.port,
  fetch: app.fetch,
  maxRequestBodySize: config.maxUploadBytes + 1024 * 1024,
};
