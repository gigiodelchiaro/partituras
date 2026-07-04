/**
 * Builds the Hono application (routes + middleware). Accepts a `DB` so tests can
 * inject an isolated in-memory database. No runtime-specific imports live here;
 * the Bun runtime concerns (static serving, `Bun.serve`) are in `index.ts`.
 */
import { Hono } from "hono";
import { logger } from "hono/logger";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "./types.ts";
import type { DB } from "./db/client.ts";
import { db as defaultDb } from "./db/client.ts";
import { config } from "./lib/config.ts";
import { pickLocale, t } from "./lib/i18n.ts";
import { HttpError } from "./lib/errors.ts";
import { loadUser } from "./middleware/auth.ts";
import { authRoutes } from "./routes/auth.ts";
import { inviteRoutes } from "./routes/invites.ts";
import { userRoutes } from "./routes/users.ts";
import { pieceRoutes } from "./routes/pieces.ts";
import { playlistRoutes } from "./routes/playlists.ts";
import { partRoutes } from "./routes/parts.ts";
import { assetRoutes } from "./routes/assets.ts";
import { shareRoutes } from "./routes/shares.ts";
import { metaRoutes } from "./routes/meta.ts";
import { adminRoutes } from "./routes/admin.ts";

export function createApp(db: DB = defaultDb) {
  const app = new Hono<AppEnv>();

  app.use("*", logger());

  // Per-request context: DB handle + negotiated locale.
  app.use(
    "*",
    createMiddleware<AppEnv>(async (c, next) => {
      c.set("db", db);
      c.set("locale", pickLocale(c.req.header("Accept-Language")));
      await next();
    }),
  );
  app.use("*", loadUser);

  const api = new Hono<AppEnv>();
  api.get("/health", (c) => c.json({ ok: true, name: "partituras", env: config.nodeEnv }));
  api.route("/auth", authRoutes());
  api.route("/invites", inviteRoutes());
  api.route("/users", userRoutes());
  api.route("/admin", adminRoutes());
  api.route("/pieces", pieceRoutes());
  api.route("/playlists", playlistRoutes());
  api.route("/parts", partRoutes());
  api.route("/", assetRoutes());
  api.route("/", shareRoutes());
  api.route("/", metaRoutes());

  app.route("/api", api);

  // Central error handler: localise HttpError codes; hide everything else as 500.
  app.onError((err, c) => {
    const locale = c.get("locale") ?? "pt-BR";
    if (err instanceof HttpError) {
      return c.json({ code: err.code, message: t(locale, err.code) }, err.status);
    }
    console.error("Unhandled error:", err);
    return c.json({ code: "errors.generic", message: t(locale, "errors.generic") }, 500);
  });

  return app;
}
