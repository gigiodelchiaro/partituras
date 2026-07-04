/**
 * Share links: authenticated creation/management, plus public view + asset
 * streaming gated by an optional password. Public routes never require a login.
 *
 * A share targets either a piece or a playlist (`target_type` + `target_id`).
 * The public view returns whichever the token points at; for a playlist, asset
 * streaming is allowed for any asset whose piece belongs to that playlist.
 */
import { Hono } from "hono";
import { and, desc, eq } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../types.ts";
import type { DB } from "../db/client.ts";
import type { ShareTargetType, ShareLink } from "../db/schema.ts";
import { shareLinks, pieces, playlists, playlistItems, assets } from "../db/schema.ts";
import { parse } from "../lib/validate.ts";
import { createShareSchema, unlockShareSchema } from "../validators/shares.ts";
import { requireAuth } from "../middleware/auth.ts";
import { notFound, HttpError } from "../lib/errors.ts";
import { randomToken } from "../lib/tokens.ts";
import { hashPassword, verifyPassword } from "../lib/password.ts";
import { config } from "../lib/config.ts";
import { getPieceDetail } from "../lib/pieces.ts";
import { getPlaylistDetail } from "../lib/playlists.ts";
import { isExpired, hasAccess, grantAccess } from "../lib/shares.ts";
import { absolutePath } from "../lib/storage.ts";
import { streamFile } from "../lib/stream.ts";

const shareUrl = (token: string) => `${config.appOrigin}/share/${token}`;
const publicShare = (s: ShareLink) => ({ ...s, url: shareUrl(s.token), hasPassword: !!s.passwordHash });

async function loadValidShare(db: DB, token: string) {
  const [share] = await db.select().from(shareLinks).where(eq(shareLinks.token, token)).limit(1);
  if (!share || isExpired(share)) return null;
  return share;
}

async function targetExists(db: DB, type: ShareTargetType, id: string): Promise<boolean> {
  const table = type === "playlist" ? playlists : pieces;
  const [row] = await db.select({ id: table.id }).from(table).where(eq(table.id, id)).limit(1);
  return !!row;
}

/** Load the shared target's payload (piece or playlist detail). Null if gone. */
async function loadTarget(db: DB, share: ShareLink) {
  if (share.targetType === "playlist") {
    const playlist = await getPlaylistDetail(db, share.targetId);
    return playlist ? { targetType: "playlist" as const, playlist } : null;
  }
  const piece = await getPieceDetail(db, share.targetId);
  return piece ? { targetType: "piece" as const, piece } : null;
}

export function shareRoutes() {
  const r = new Hono<AppEnv>();

  // --- Authenticated: create / list / revoke (per target type) ---
  async function createShare(c: Context<AppEnv>, type: ShareTargetType, id: string) {
    const db = c.get("db");
    const input = parse(createShareSchema, await c.req.json().catch(() => ({})));
    if (!(await targetExists(db, type, id))) throw notFound();

    const expiresAt = input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86_400_000) : null;
    const [share] = await db
      .insert(shareLinks)
      .values({
        targetType: type,
        targetId: id,
        token: randomToken(18),
        passwordHash: input.password ? await hashPassword(input.password) : null,
        expiresAt,
        createdBy: c.get("user")!.id,
      })
      .returning();
    return c.json(publicShare(share!), 201);
  }

  async function listShares(c: Context<AppEnv>, type: ShareTargetType, id: string) {
    const rows = await c
      .get("db")
      .select()
      .from(shareLinks)
      .where(and(eq(shareLinks.targetType, type), eq(shareLinks.targetId, id)))
      .orderBy(desc(shareLinks.createdAt));
    return c.json(rows.map(publicShare));
  }

  r.post("/pieces/:id/share", requireAuth, (c) => createShare(c, "piece", c.req.param("id")));
  r.get("/pieces/:id/shares", requireAuth, (c) => listShares(c, "piece", c.req.param("id")));
  r.post("/playlists/:id/share", requireAuth, (c) => createShare(c, "playlist", c.req.param("id")));
  r.get("/playlists/:id/shares", requireAuth, (c) => listShares(c, "playlist", c.req.param("id")));

  r.delete("/shares/:id", requireAuth, async (c) => {
    const db = c.get("db");
    const [deleted] = await db.delete(shareLinks).where(eq(shareLinks.id, c.req.param("id"))).returning({ id: shareLinks.id });
    if (!deleted) throw notFound();
    return c.body(null, 204);
  });

  // --- Public: view + unlock + asset streaming ---
  r.get("/share/:token", async (c) => {
    const db = c.get("db");
    const share = await loadValidShare(db, c.req.param("token"));
    if (!share) throw notFound();
    if (share.passwordHash && !hasAccess(c, share)) return c.json({ requiresPassword: true });

    const target = await loadTarget(db, share);
    if (!target) throw notFound();
    return c.json({ requiresPassword: false, ...target });
  });

  r.post("/share/:token", async (c) => {
    const db = c.get("db");
    const share = await loadValidShare(db, c.req.param("token"));
    if (!share) throw notFound();

    if (share.passwordHash) {
      const input = parse(unlockShareSchema, await c.req.json());
      if (!(await verifyPassword(input.password, share.passwordHash))) {
        throw new HttpError(401, "errors.wrongPassword");
      }
      grantAccess(c, share);
    }
    const target = await loadTarget(db, share);
    if (!target) throw notFound();
    return c.json({ requiresPassword: false, ...target });
  });

  r.get("/share/:token/assets/:assetId", async (c) => {
    const db = c.get("db");
    const share = await loadValidShare(db, c.req.param("token"));
    if (!share) throw notFound();
    if (!hasAccess(c, share)) throw new HttpError(401, "errors.wrongPassword");

    const [asset] = await db.select().from(assets).where(eq(assets.id, c.req.param("assetId"))).limit(1);
    if (!asset || !(await assetInShare(db, share, asset.pieceId))) throw notFound();

    const path = absolutePath(asset.storagePath);
    if (!(await Bun.file(path).exists())) throw notFound();
    return streamFile(c, path, asset.mime, asset.filename);
  });

  return r;
}

/** Is an asset's piece reachable through this share? */
async function assetInShare(db: DB, share: ShareLink, assetPieceId: string): Promise<boolean> {
  if (share.targetType === "piece") return assetPieceId === share.targetId;
  const [row] = await db
    .select({ id: playlistItems.id })
    .from(playlistItems)
    .where(and(eq(playlistItems.playlistId, share.targetId), eq(playlistItems.pieceId, assetPieceId)))
    .limit(1);
  return !!row;
}
