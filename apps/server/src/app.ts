/**
 * Builds the Hono application (routes + middleware) with no runtime-specific
 * imports, so it can be exercised by tests via `app.request(...)`. The Bun
 * runtime concerns (static file serving, `Bun.serve`) live in `index.ts`.
 */
import { Hono } from "hono";
import { logger } from "hono/logger";
import { config } from "./lib/config.ts";

export function createApp() {
  const app = new Hono();
  app.use("*", logger());

  const api = new Hono();
  api.get("/health", (c) => c.json({ ok: true, name: "partituras", env: config.nodeEnv }));

  app.route("/api", api);
  return app;
}
