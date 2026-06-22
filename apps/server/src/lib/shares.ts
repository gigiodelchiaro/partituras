/**
 * Public share-link access control. A password-protected share is "unlocked" by
 * POSTing the password, which sets an httpOnly cookie whose value is an HMAC of
 * the token — so the browser can then stream assets (audio/PDF) for that share
 * without re-sending the password on every request.
 */
import { createHmac } from "node:crypto";
import { getCookie, setCookie } from "hono/cookie";
import type { Context } from "hono";
import type { ShareLink } from "../db/schema.ts";
import { config } from "./config.ts";

export const unlockCookieName = (token: string) => `pshare_${token}`;

function unlockValue(token: string): string {
  return createHmac("sha256", config.sessionSecret).update(`share:${token}`).digest("hex");
}

export function isExpired(share: ShareLink): boolean {
  return !!share.expiresAt && share.expiresAt.getTime() <= Date.now();
}

/** Whether the request is allowed to see the share's content. */
export function hasAccess(c: Context, share: ShareLink): boolean {
  if (!share.passwordHash) return true;
  return getCookie(c, unlockCookieName(share.token)) === unlockValue(share.token);
}

export function grantAccess(c: Context, share: ShareLink): void {
  setCookie(c, unlockCookieName(share.token), unlockValue(share.token), {
    httpOnly: true,
    sameSite: "Lax",
    secure: config.isProd,
    path: "/api/share",
    maxAge: 8 * 60 * 60,
  });
}
