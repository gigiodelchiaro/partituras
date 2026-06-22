/** Metadata for the UI: ensemble presets + default part labels. Auth required. */
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import { ENSEMBLE_PRESETS } from "../lib/ensembles.ts";
import { requireAuth } from "../middleware/auth.ts";

export function metaRoutes() {
  const r = new Hono<AppEnv>();
  // Per-route auth (not a catch-all) so mounting at "/" doesn't intercept other
  // unmatched /api paths.
  r.get("/ensembles", requireAuth, (c) => c.json(Object.values(ENSEMBLE_PRESETS)));
  return r;
}
