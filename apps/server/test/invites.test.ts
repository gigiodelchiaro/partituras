import { describe, it, expect, beforeEach } from "bun:test";
import { createApp } from "../src/app.ts";
import { makeTestDb, makeUser, req, loginAs, body } from "./helpers.ts";

let db: ReturnType<typeof makeTestDb>;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  db = makeTestDb();
  app = createApp(db);
  await makeUser(db, { email: "admin@example.com", password: "password1", role: "admin" });
  await makeUser(db, { email: "member@example.com", password: "password1", role: "member" });
});

describe("invites (admin only)", () => {
  it("rejects anonymous and non-admin callers", async () => {
    const anon = await req(app, "/api/invites", { body: {} });
    expect(anon.status).toBe(401);

    const memberCookie = await loginAs(app, "member@example.com", "password1");
    const member = await req(app, "/api/invites", { body: { role: "member" }, cookie: memberCookie });
    expect(member.status).toBe(403);
  });

  it("lets an admin create, list and delete invites", async () => {
    const cookie = await loginAs(app, "admin@example.com", "password1");

    const created = await req(app, "/api/invites", { body: { role: "member" }, cookie });
    expect(created.status).toBe(201);
    const invite = await body(created);
    expect(invite.token).toBeTruthy();
    expect(invite.link).toContain(`token=${invite.token}`);

    const list = await req(app, "/api/invites", { cookie });
    expect((await body(list)).length).toBe(1);

    const del = await req(app, `/api/invites/${invite.id}`, { method: "DELETE", cookie });
    expect(del.status).toBe(204);

    const list2 = await req(app, "/api/invites", { cookie });
    expect((await body(list2)).length).toBe(0);
  });
});
