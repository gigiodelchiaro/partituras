import { describe, it, expect, beforeEach } from "bun:test";
import { createApp } from "../src/app.ts";
import { makeTestDb, makeUser, req, loginAs, body } from "./helpers.ts";

let db: ReturnType<typeof makeTestDb>;
let app: ReturnType<typeof createApp>;
let cookie: string;

beforeEach(async () => {
  db = makeTestDb();
  app = createApp(db);
  await makeUser(db, { email: "u@example.com", password: "password1" });
  cookie = await loginAs(app, "u@example.com", "password1");
});

const create = (data: object) => req(app, "/api/pieces", { body: data, cookie });

describe("pieces auth", () => {
  it("requires authentication", async () => {
    expect((await req(app, "/api/pieces")).status).toBe(401);
  });
});

describe("ensemble presets drive default parts", () => {
  it("a choir piece auto-fills S/A/T/B parts", async () => {
    const res = await create({ title: "Ave Maria", ensembleType: "choir" });
    expect(res.status).toBe(201);
    const piece = await body(res);
    expect(piece.parts.map((p: any) => p.label)).toEqual(["Soprano", "Contralto", "Tenor", "Baixo"]);
  });

  it("a piano piece yields a single Piano part (expansion check)", async () => {
    const piece = await body(await create({ title: "Prelude", ensembleType: "piano" }));
    expect(piece.parts.map((p: any) => p.label)).toEqual(["Piano"]);
  });

  it("explicit parts override the preset", async () => {
    const piece = await body(
      await create({ title: "Quartet", ensembleType: "ensemble", parts: [{ label: "Violin I" }, { label: "Cello" }] }),
    );
    expect(piece.parts.map((p: any) => p.label)).toEqual(["Violin I", "Cello"]);
  });

  it("exposes presets via GET /api/ensembles", async () => {
    const presets = await body(await req(app, "/api/ensembles", { cookie }));
    const choir = presets.find((p: any) => p.type === "choir");
    expect(choir.defaultParts).toContain("Soprano");
  });
});

describe("list exposes asset kinds", () => {
  it("reports the distinct asset kinds a piece holds", async () => {
    const piece = await body(await create({ title: "With files" }));
    const fd = new FormData();
    fd.append("kind", "pdf");
    fd.append("file", new File([new TextEncoder().encode("%PDF-1.4\n%%EOF\n")], "s.pdf", { type: "application/pdf" }));
    await app.request(`/api/pieces/${piece.id}/assets`, { method: "POST", headers: { Cookie: cookie }, body: fd });

    const list = await body(await req(app, "/api/pieces", { cookie }));
    const row = list.find((p: any) => p.id === piece.id);
    expect(row.assetKinds).toEqual(["pdf"]);
  });
});

describe("search + filters", () => {
  beforeEach(async () => {
    await create({ title: "Ave Maria", composer: "Schubert", tags: ["sacra"] });
    await create({ title: "Bohemian Rhapsody", composer: "Queen", ensembleType: "piano", tags: ["pop"] });
  });

  it("full-text search matches title and composer (accent-insensitive prefix)", async () => {
    const byTitle = await body(await req(app, "/api/pieces?q=ave", { cookie }));
    expect(byTitle.map((p: any) => p.title)).toEqual(["Ave Maria"]);

    const byComposer = await body(await req(app, "/api/pieces?q=queen", { cookie }));
    expect(byComposer.map((p: any) => p.title)).toEqual(["Bohemian Rhapsody"]);
  });

  it("filters by tag and by ensemble", async () => {
    const byTag = await body(await req(app, "/api/pieces?tag=pop", { cookie }));
    expect(byTag.map((p: any) => p.title)).toEqual(["Bohemian Rhapsody"]);

    const byEnsemble = await body(await req(app, "/api/pieces?ensemble=piano", { cookie }));
    expect(byEnsemble.map((p: any) => p.title)).toEqual(["Bohemian Rhapsody"]);
  });

  it("returns empty for non-matching query", async () => {
    expect((await body(await req(app, "/api/pieces?q=zzzznope", { cookie }))).length).toBe(0);
  });
});

describe("update + delete keep search in sync", () => {
  it("updating title is reflected in search", async () => {
    const piece = await body(await create({ title: "Old Title" }));
    await req(app, `/api/pieces/${piece.id}`, { method: "PATCH", body: { title: "Brand New" }, cookie });

    expect((await body(await req(app, "/api/pieces?q=old", { cookie }))).length).toBe(0);
    expect((await body(await req(app, "/api/pieces?q=brand", { cookie }))).length).toBe(1);
  });

  it("deleting a piece removes it from list and search", async () => {
    const piece = await body(await create({ title: "Temporary" }));
    const del = await req(app, `/api/pieces/${piece.id}`, { method: "DELETE", cookie });
    expect(del.status).toBe(204);
    expect((await body(await req(app, "/api/pieces?q=temporary", { cookie }))).length).toBe(0);
    expect((await req(app, `/api/pieces/${piece.id}`, { cookie })).status).toBe(404);
  });
});

describe("lyrics + biblical reference", () => {
  it("stores and returns lyrics and the biblical reference", async () => {
    const piece = await body(
      await create({
        title: "Salmo 23",
        ensembleType: "choir",
        lyrics: "O Senhor é o meu pastor\nnada me faltará",
        biblicalReference: "Sl 23,1",
      }),
    );
    const detail = await body(await req(app, `/api/pieces/${piece.id}`, { cookie }));
    expect(detail.lyrics).toContain("meu pastor");
    expect(detail.biblicalReference).toBe("Sl 23,1");
  });

  it("full-text search matches a line of lyrics and the biblical reference", async () => {
    await create({
      title: "Hymn",
      ensembleType: "choir",
      lyrics: "amazing grace how sweet the sound",
      biblicalReference: "Jo 9,25",
    });
    expect((await body(await req(app, "/api/pieces?q=sweet", { cookie }))).map((p: any) => p.title)).toEqual(["Hymn"]);
    expect((await body(await req(app, "/api/pieces?q=jo", { cookie }))).map((p: any) => p.title)).toEqual(["Hymn"]);
  });

  it("clearing lyrics via update is reflected in search", async () => {
    const piece = await body(await create({ title: "Temp", lyrics: "uniquelyricword" }));
    expect((await body(await req(app, "/api/pieces?q=uniquelyricword", { cookie }))).length).toBe(1);
    await req(app, `/api/pieces/${piece.id}`, { method: "PATCH", body: { lyrics: "" }, cookie });
    expect((await body(await req(app, "/api/pieces?q=uniquelyricword", { cookie }))).length).toBe(0);
  });
});

describe("lyricist", () => {
  it("stores, returns and searches by lyricist", async () => {
    const piece = await body(await create({ title: "Cantata", composer: "Bach", lyricist: "Picander" }));
    const detail = await body(await req(app, `/api/pieces/${piece.id}`, { cookie }));
    expect(detail.lyricist).toBe("Picander");
    expect((await body(await req(app, "/api/pieces?q=picander", { cookie }))).map((p: any) => p.title)).toEqual(["Cantata"]);
  });

  it("clearing lyricist via update is reflected in search", async () => {
    const piece = await body(await create({ title: "Tmp", lyricist: "uniquepoetword" }));
    expect((await body(await req(app, "/api/pieces?q=uniquepoetword", { cookie }))).length).toBe(1);
    await req(app, `/api/pieces/${piece.id}`, { method: "PATCH", body: { lyricist: "" }, cookie });
    expect((await body(await req(app, "/api/pieces?q=uniquepoetword", { cookie }))).length).toBe(0);
  });
});

describe("parts management", () => {
  it("adds, updates and deletes parts", async () => {
    const piece = await body(await create({ title: "Song", ensembleType: "other" }));
    const added = await body(await req(app, `/api/pieces/${piece.id}/parts`, { body: { label: "Lead" }, cookie }));
    expect(added.label).toBe("Lead");

    const patched = await body(await req(app, `/api/parts/${added.id}`, { method: "PATCH", body: { label: "Melody" }, cookie }));
    expect(patched.label).toBe("Melody");

    const del = await req(app, `/api/parts/${added.id}`, { method: "DELETE", cookie });
    expect(del.status).toBe(204);

    const detail = await body(await req(app, `/api/pieces/${piece.id}`, { cookie }));
    expect(detail.parts.length).toBe(0);
  });
});
