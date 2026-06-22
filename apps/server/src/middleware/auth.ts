/**
 * Auth middleware. `loadUser` populates the context from the session cookie on
 * every request (without failing if absent); `requireAuth`/`requireAdmin` guard
 * protected routes.
 */
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../types.ts";
import { SESSION_COOKIE, validateSession } from "../lib/session.ts";
import { unauthorized, forbidden } from "../lib/errors.ts";

export const loadUser = createMiddleware<AppEnv>(async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const found = await validateSession(c.get("db"), token);
    if (found) {
      c.set("user", found.user);
      c.set("session", found.session);
    }
  }
  await next();
});

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get("user")) throw unauthorized();
  await next();
});

export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user) throw unauthorized();
  if (user.role !== "admin") throw forbidden();
  await next();
});
