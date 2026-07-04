import { describe, it, expect, beforeEach } from "bun:test";
import { createApp } from "../src/app.ts";
import { youtubeId } from "../src/routes/meta.ts";
import { isValidBiblicalReference } from "../src/lib/bible.ts";
import { makeTestDb, makeUser, req, loginAs, body } from "./helpers.ts";

let db: ReturnType<typeof makeTestDb>;
let app: ReturnType<typeof createApp>;
let cookie: string;

beforeEach(async () => {
  db = makeTestDb();
  app = createApp(db);
  await makeUser(db, { email: "admin@example.com", password: "password1", role: "admin" });
  cookie = await loginAs(app, "admin@example.com", "password1");
});

describe("meta routes", () => {
  it("requires authentication", async () => {
    expect((await req(app, "/api/languages")).status).toBe(401);
    expect((await req(app, "/api/tags")).status).toBe(401);
  });

  it("lists languages with i18n label keys", async () => {
    const res = await req(app, "/api/languages", { cookie });
    expect(res.status).toBe(200);
    const langs = await body(res);
    expect(langs.find((l: any) => l.code === "pt-BR")?.labelKey).toBe("language.pt-BR");
    expect(langs.find((l: any) => l.code === "la")).toBeTruthy(); // Latin, for sacred repertoire
  });

  it("rejects a non-YouTube url for metadata lookup", async () => {
    const res = await req(app, `/api/youtube?url=${encodeURIComponent("https://example.com/x")}`, { cookie });
    expect(res.status).toBe(400);
  });

  it("suggests existing composers and arrangers", async () => {
    await req(app, "/api/pieces", { body: { title: "A", ensembleType: "choir", composer: "Bach", arranger: "Smith" }, cookie });
    const s = await body(await req(app, "/api/suggestions", { cookie }));
    expect(s.composers).toContain("Bach");
    expect(s.arrangers).toContain("Smith");
  });

  it("validates the language against the known set", async () => {
    const ok = await req(app, "/api/pieces", { body: { title: "Latin piece", ensembleType: "choir", language: "la" }, cookie });
    expect(ok.status).toBe(201);
    const bad = await req(app, "/api/pieces", { body: { title: "Bad", ensembleType: "choir", language: "klingon" }, cookie });
    expect(bad.status).toBe(400);
  });
});

describe("dynamic tags (create / list / prune)", () => {
  const tagNames = async () =>
    (await body(await req(app, "/api/tags", { cookie }))).map((t: any) => t.name).sort();

  it("prunes orphan tags on retag and on piece delete", async () => {
    const piece = await body(
      await req(app, "/api/pieces", { body: { title: "P1", ensembleType: "choir", tags: ["natal", "sacra"] }, cookie }),
    );
    expect(await tagNames()).toEqual(["natal", "sacra"]);

    // Drop "natal" -> it becomes unreferenced and is pruned.
    await req(app, `/api/pieces/${piece.id}`, { method: "PATCH", body: { tags: ["sacra", "advento"] }, cookie });
    expect(await tagNames()).toEqual(["advento", "sacra"]);

    await req(app, `/api/pieces/${piece.id}`, { method: "DELETE", cookie });
    expect(await tagNames()).toEqual([]);
  });

  it("keeps a tag still used by another piece", async () => {
    const a = await body(await req(app, "/api/pieces", { body: { title: "A", ensembleType: "choir", tags: ["shared"] }, cookie }));
    await req(app, "/api/pieces", { body: { title: "B", ensembleType: "choir", tags: ["shared"] }, cookie });
    await req(app, `/api/pieces/${a.id}`, { method: "DELETE", cookie });
    expect(await tagNames()).toEqual(["shared"]);
  });
});

describe("biblical references (Catholic format)", () => {
  it("lists bible books with abbreviations", async () => {
    const books = await body(await req(app, "/api/bible-books", { cookie }));
    expect(books.find((b: any) => b.abbr === "Sl")?.name).toBe("Salmos");
    expect(books).toHaveLength(73); // full Catholic canon
  });

  it("accepts a valid reference, with optional Cf. and multiple parts", async () => {
    const ok = await req(app, "/api/pieces", {
      body: { title: "P", ensembleType: "choir", biblicalReference: "Cf. Mt 5,3-12; Lc 6,20-23" },
      cookie,
    });
    expect(ok.status).toBe(201);
    expect((await body(ok)).biblicalReference).toBe("Cf. Mt 5,3-12; Lc 6,20-23");
  });

  it("rejects an unknown book abbreviation or a malformed locus", async () => {
    const badBook = await req(app, "/api/pieces", { body: { title: "A", ensembleType: "choir", biblicalReference: "Xx 1,1" }, cookie });
    expect(badBook.status).toBe(400);
    const noLocus = await req(app, "/api/pieces", { body: { title: "B", ensembleType: "choir", biblicalReference: "Sl" }, cookie });
    expect(noLocus.status).toBe(400);
  });

  it("validates the canonical format directly", () => {
    expect(isValidBiblicalReference("")).toBe(true);
    expect(isValidBiblicalReference("Sl 23,1-6")).toBe(true);
    expect(isValidBiblicalReference("Cf. Jo 3,16")).toBe(true);
    expect(isValidBiblicalReference("1Cor 13,4-7")).toBe(true);
    expect(isValidBiblicalReference("Salmo 23")).toBe(false); // full name, not the abbreviation
    expect(isValidBiblicalReference("Jo")).toBe(false);
  });
});

describe("youtubeId", () => {
  it("extracts ids from the common url shapes", () => {
    expect(youtubeId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://example.com")).toBeNull();
    expect(youtubeId("not a url")).toBeNull();
  });
});
