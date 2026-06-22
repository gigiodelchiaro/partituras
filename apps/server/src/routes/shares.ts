/**
 * Share links: authenticated creation/management, plus public view + asset
 * streaming gated by an optional password. Public routes never require a login.
 */
import { Hono } from "hono";
import { desc, eq } from "drizzle-orm";
import type { AppEnv } from "../types.ts";
import { shareLinks, pieces } from "../db/schema.ts";
import { parse } from "../lib/validate.ts";
import { createShareSchema, unlockShareSchema } from "../validators/shares.ts";
import { requireAuth } from "../middleware/auth.ts";
import { notFound, HttpError } from "../lib/errors.ts";
import { randomToken } from "../lib/tokens.ts";
import { hashPassword, verifyPassword } from "../lib/password.ts";
import { config } from "../lib/config.ts";
import { getPieceDetail } from "../lib/pieces.ts";
import { isExpired, hasAccess, grantAccess } from "../lib/shares.ts";
import { absolutePath } from "../lib/storage.ts";
import { streamFile } from "../lib/stream.ts";
import { assets } from "../db/schema.ts";
import { and } from "drizzle-orm";

const shareUrl = (token: string) => `${config.appOrigin}/share/${token}`;

async function loadValidShare(db: AppEnv["Variables"]["db"], token: string) {
  const [share] = await db.select().from(shareLinks).where(eq(shareLinks.token, token)).limit(1);
  if (!share || isExpired(share)) return null;
  return share;
}

export function shareRoutes() {
  const r = new Hono<AppEnv>();

  // --- Authenticated: create / list / revoke ---
  r.post("/pieces/:id/share", requireAuth, async (c) => {
    const pieceId = c.req.param("id");
    const db = c.get("db");
    const input = parse(createShareSchema, await c.req.json().catch(() => ({})));

    const [piece] = await db.select({ id: pieces.id }).from(pieces).where(eq(pieces.id, pieceId)).limit(1);
    if (!piece) throw notFound();

    const expiresAt = input.expiresInDays
      ? new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000)
      : null;
    const [share] = await db
      .insert(shareLinks)
      .values({
        pieceId,
        token: randomToken(18),
        passwordHash: input.password ? await hashPassword(input.password) : null,
        expiresAt,
        createdBy: c.get("user")!.id,
      })
      .returning();
    return c.json({ ...share, url: shareUrl(share!.token), hasPassword: !!share!.passwordHash }, 201);
  });

  r.get("/pieces/:id/shares", requireAuth, async (c) => {
    const db = c.get("db");
    const rows = await db
      .select()
      .from(shareLinks)
      .where(eq(shareLinks.pieceId, c.req.param("id")))
      .orderBy(desc(shareLinks.createdAt));
    return c.json(rows.map((s) => ({ ...s, url: shareUrl(s.token), hasPassword: !!s.passwordHash })));
  });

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

    if (share.passwordHash && !hasAccess(c, share)) {
      return c.json({ requiresPassword: true });
    }
    const piece = await getPieceDetail(db, share.pieceId);
    if (!piece) throw notFound();
    return c.json({ requiresPassword: false, piece });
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
    const piece = await getPieceDetail(db, share.pieceId);
    if (!piece) throw notFound();
    return c.json({ requiresPassword: false, piece });
  });

  r.get("/share/:token/assets/:assetId", async (c) => {
    const db = c.get("db");
    const share = await loadValidShare(db, c.req.param("token"));
    if (!share) throw notFound();
    if (!hasAccess(c, share)) throw new HttpError(401, "errors.wrongPassword");

    const [asset] = await db
      .select()
      .from(assets)
      .where(and(eq(assets.id, c.req.param("assetId")), eq(assets.pieceId, share.pieceId)))
      .limit(1);
    if (!asset) throw notFound();
    const path = absolutePath(asset.storagePath);
    if (!(await Bun.file(path).exists())) throw notFound();
    return streamFile(c, path, asset.mime, asset.filename);
  });

  return r;
}
