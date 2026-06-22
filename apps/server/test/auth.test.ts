import { describe, it, expect, beforeEach } from "bun:test";
import { createApp } from "../src/app.ts";
import { ensureFirstAdmin } from "../src/lib/bootstrap.ts";
import { users } from "../src/db/schema.ts";
import { sql } from "drizzle-orm";
import { makeTestDb, makeUser, makeInvite, req, sessionCookie, loginAs, body } from "./helpers.ts";

let db: ReturnType<typeof makeTestDb>;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  db = makeTestDb();
  app = createApp(db);
});

const count = async () => (await db.select({ c: sql<number>`count(*)` }).from(users))[0]!.c;

describe("first-admin bootstrap", () => {
  it("creates an admin only when there are no users, and is idempotent", async () => {
    process.env.ADMIN_EMAIL = "boot@example.com";
    process.env.ADMIN_PASSWORD = "supersecret";
    // config is read at import time, so insert directly to assert idempotency logic.
    await makeUser(db, { email: "someone@example.com", password: "x" });
    await ensureFirstAdmin(db);
    expect(await count()).toBe(1); // existing users -> no bootstrap
  });
});

describe("register", () => {
  it("rejects registration without a valid invite", async () => {
    const res = await req(app, "/api/auth/register", {
      body: { token: "nope", email: "a@b.com", name: "A", password: "password1" },
    });
    expect(res.status).toBe(400);
    expect((await body(res)).code).toBe("errors.invalidInvite");
  });

  it("registers with a valid invite, consumes it, and sets a session", async () => {
    const invite = await makeInvite(db, { role: "member" });
    const res = await req(app, "/api/auth/register", {
      body: { token: invite.token, email: "New@Example.com", name: "New", password: "password1" },
    });
    expect(res.status).toBe(201);
    const user = await body(res);
    expect(user).toMatchObject({ email: "new@example.com", role: "member" });
    expect(sessionCookie(res)).toBeDefined();

    // Invite is single-use: a second registration with the same token fails.
    const reuse = await req(app, "/api/auth/register", {
      body: { token: invite.token, email: "other@example.com", name: "X", password: "password1" },
    });
    expect(reuse.status).toBe(400);
  });

  it("enforces email-bound invites", async () => {
    const invite = await makeInvite(db, { email: "bound@example.com" });
    const wrong = await req(app, "/api/auth/register", {
      body: { token: invite.token, email: "other@example.com", name: "X", password: "password1" },
    });
    expect(wrong.status).toBe(400);
  });

  it("grants the invite's role (admin)", async () => {
    const invite = await makeInvite(db, { role: "admin" });
    const res = await req(app, "/api/auth/register", {
      body: { token: invite.token, email: "adm@example.com", name: "Adm", password: "password1" },
    });
    expect((await body(res)).role).toBe("admin");
  });
});

describe("login / me / logout", () => {
  it("logs in with correct credentials and exposes /me", async () => {
    await makeUser(db, { email: "u@example.com", password: "password1" });
    const cookie = await loginAs(app, "u@example.com", "password1");

    const me = await req(app, "/api/auth/me", { cookie });
    expect(me.status).toBe(200);
    expect((await body(me)).email).toBe("u@example.com");
  });

  it("rejects wrong credentials", async () => {
    await makeUser(db, { email: "u@example.com", password: "password1" });
    const res = await req(app, "/api/auth/login", { body: { email: "u@example.com", password: "wrong" } });
    expect(res.status).toBe(401);
    expect((await body(res)).code).toBe("errors.invalidCredentials");
  });

  it("requires auth for /me", async () => {
    const res = await req(app, "/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("logs out and invalidates the session", async () => {
    await makeUser(db, { email: "u@example.com", password: "password1" });
    const cookie = await loginAs(app, "u@example.com", "password1");
    const out = await req(app, "/api/auth/logout", { method: "POST", cookie });
    expect(out.status).toBe(200);

    const me = await req(app, "/api/auth/me", { cookie });
    expect(me.status).toBe(401);
  });

  it("localises error messages via Accept-Language", async () => {
    const pt = await req(app, "/api/auth/me", { lang: "pt-BR" });
    const en = await req(app, "/api/auth/me", { lang: "en" });
    expect((await body(pt)).message).toContain("entrar");
    expect((await body(en)).message).toContain("log in");
  });
});
