import { describe, it, expect, beforeEach } from "bun:test";
import { createApp } from "../src/app.ts";
import { makeTestDb, makeUser, req, loginAs, body } from "./helpers.ts";

let db: ReturnType<typeof makeTestDb>;
let app: ReturnType<typeof createApp>;
let adminCookie: string;
let memberCookie: string;

beforeEach(async () => {
  db = makeTestDb();
  app = createApp(db);
  await makeUser(db, { email: "admin@example.com", password: "password1", role: "admin" });
  await makeUser(db, { email: "member@example.com", password: "password1" });
  adminCookie = await loginAs(app, "admin@example.com", "password1");
  memberCookie = await loginAs(app, "member@example.com", "password1");
});

const create = (data: object, cookie: string) => req(app, "/api/pieces", { body: data, cookie });

describe("part-name aliases", () => {
  it("only admins can manage aliases", async () => {
    const asMember = await req(app, "/api/admin/aliases", { method: "PUT", body: { alias: "Contralto", canonical: "Alto" }, cookie: memberCookie });
    expect(asMember.status).toBe(403);
    const asAdmin = await req(app, "/api/admin/aliases", { method: "PUT", body: { alias: "Contralto", canonical: "Alto" }, cookie: adminCookie });
    expect(asAdmin.status).toBe(201);
  });

  it("resolves an aliased part to its canonical voice on the piece + in the list", async () => {
    await req(app, "/api/admin/aliases", { method: "PUT", body: { alias: "Contralto", canonical: "Alto" }, cookie: adminCookie });

    const piece = await body(
      await create({ title: "Motet", ensembleType: "ensemble", parts: [{ label: "Contralto" }, { label: "Tenor" }] }, adminCookie),
    );
    // Original label is kept; canonical is resolved from the alias.
    const alto = piece.parts.find((p: any) => p.label === "Contralto");
    expect(alto.canonical).toBe("Alto");
    expect(piece.parts.find((p: any) => p.label === "Tenor").canonical).toBe("Tenor"); // own canonical

    const list = await body(await req(app, "/api/pieces", { cookie: adminCookie }));
    const row = list.find((p: any) => p.id === piece.id);
    expect(row.voices.sort()).toEqual(["Alto", "Tenor"]);
  });
});

describe("alternative piece names", () => {
  it("are searchable via full-text search", async () => {
    await create({ title: "Cantata", altTitles: "Wachet auf\nSleepers Zyzzyx" }, adminCookie);
    const hits = await body(await req(app, "/api/pieces?q=zyzzyx", { cookie: adminCookie }));
    expect(hits.map((p: any) => p.title)).toEqual(["Cantata"]);
  });
});
