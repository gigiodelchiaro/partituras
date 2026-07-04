/** Metadata for the UI: ensemble/language presets, live tags, field suggestions
 *  and YouTube link lookup. Auth required (per-route, not a catch-all, so mounting
 *  at "/" doesn't intercept other unmatched /api paths). */
import { Hono } from "hono";
import { isNotNull } from "drizzle-orm";
import type { AppEnv } from "../types.ts";
import { pieces } from "../db/schema.ts";
import { ENSEMBLE_PRESETS } from "../lib/ensembles.ts";
import { LANGUAGES } from "../lib/languages.ts";
import { BIBLE_BOOKS } from "../lib/bible.ts";
import { listTags } from "../lib/pieces.ts";
import { requireAuth } from "../middleware/auth.ts";
import { badRequest } from "../lib/errors.ts";

/** Extract an 11-char video id from the common YouTube URL shapes, or null. */
export function youtubeId(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return /^[\w-]{11}$/.test(u.pathname.slice(1)) ? u.pathname.slice(1) : null;
    if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
      if (u.pathname === "/watch") {
        const v = u.searchParams.get("v");
        return v && /^[\w-]{11}$/.test(v) ? v : null;
      }
      const m = u.pathname.match(/^\/(?:embed|shorts|v)\/([\w-]{11})/);
      return m ? m[1]! : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function metaRoutes() {
  const r = new Hono<AppEnv>();

  r.get("/ensembles", requireAuth, (c) => c.json(Object.values(ENSEMBLE_PRESETS)));
  r.get("/languages", requireAuth, (c) => c.json(LANGUAGES));
  r.get("/bible-books", requireAuth, (c) => c.json(BIBLE_BOOKS));

  r.get("/tags", requireAuth, async (c) => c.json(await listTags(c.get("db"))));

  // Distinct existing composer/arranger names, for type-ahead reuse.
  r.get("/suggestions", requireAuth, async (c) => {
    const db = c.get("db");
    const [composerRows, arrangerRows] = await Promise.all([
      db.selectDistinct({ v: pieces.composer }).from(pieces).where(isNotNull(pieces.composer)).orderBy(pieces.composer),
      db.selectDistinct({ v: pieces.arranger }).from(pieces).where(isNotNull(pieces.arranger)).orderBy(pieces.arranger),
    ]);
    const names = (rows: { v: string | null }[]) => rows.map((x) => x.v).filter((v): v is string => !!v);
    return c.json({ composers: names(composerRows), arrangers: names(arrangerRows) });
  });

  // Resolve a YouTube link's title/author via the public oEmbed endpoint. Always
  // succeeds (returns nulls) unless the URL itself isn't a YouTube link.
  r.get("/youtube", requireAuth, async (c) => {
    const vid = youtubeId(c.req.query("url") ?? "");
    if (!vid) throw badRequest();
    const empty = { title: null, author: null, thumbnail: null };
    try {
      const target = `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${vid}`,
      )}&format=json`;
      const res = await fetch(target, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) return c.json(empty);
      const d = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
      return c.json({ title: d.title ?? null, author: d.author_name ?? null, thumbnail: d.thumbnail_url ?? null });
    } catch {
      return c.json(empty);
    }
  });

  return r;
}
