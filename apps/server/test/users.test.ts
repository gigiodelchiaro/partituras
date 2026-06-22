import { describe, it, expect, beforeEach } from "bun:test";
import { createApp } from "../src/app.ts";
import { makeTestDb, makeUser, req, loginAs, body } from "./helpers.ts";

let db: ReturnType<typeof makeTestDb>;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  db = makeTestDb();
  app = createApp(db);
  await makeUser(db, { email: "admin@example.com", password: "password1", role: "admin", name: "Admin" });
  await makeUser(db, { email: "member@example.com", password: "password1", role: "member", name: "Member" });
});

describe("GET /users (admin only)", () => {
  it("forbids non-admins and lists users for admins (no password hash)", async () => {
    const memberCookie = await loginAs(app, "member@example.com", "password1");
    expect((await req(app, "/api/users", { cookie: memberCookie })).status).toBe(403);

    const adminCookie = await loginAs(app, "admin@example.com", "password1");
    const users = await body(await req(app, "/api/users", { cookie: adminCookie }));
    expect(users.length).toBe(2);
    expect(users[0]).not.toHaveProperty("passwordHash");
  });
});
