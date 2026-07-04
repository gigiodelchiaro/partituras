import { describe, it, expect } from "vitest";
import { searchPieces, normalizeText, type LibraryFilters } from "@/lib/pieceSearch";
import type { PieceSummary } from "@/types";

const piece = (over: Partial<PieceSummary>): PieceSummary => ({
  id: "x",
  title: "",
  composer: null,
  arranger: null,
  lyricist: null,
  language: null,
  ensembleType: "choir",
  description: null,
  lyrics: null,
  biblicalReference: null,
  youtubeUrl: null,
  createdAt: "",
  updatedAt: "",
  altTitles: null,
  tags: [],
  partCount: 0,
  voices: [],
  assetKinds: [],
  ...over,
});

const noFilter = (query: string): LibraryFilters => ({ query, ensemble: "", tag: "" });

const items: PieceSummary[] = [
  piece({ id: "a", title: "Ave Maria", composer: "Schubert", lyricist: "Walter Scott", tags: ["sacra"] }),
  piece({ id: "b", title: "Cântico de Natal", composer: "José Maurício", tags: ["natal"], lyrics: "aleluia ao rei" }),
  piece({ id: "c", title: "Hino", ensembleType: "piano" }),
];

describe("searchPieces", () => {
  it("returns everything when the query is blank", () => {
    expect(searchPieces(items, noFilter("")).length).toBe(3);
  });

  it("is diacritic-insensitive both ways", () => {
    expect(searchPieces(items, noFilter("cantico")).map((p) => p.id)).toEqual(["b"]);
    expect(searchPieces(items, noFilter("jose")).map((p) => p.id)).toEqual(["b"]);
  });

  it("AND-combines terms as prefixes across fields", () => {
    // "ave" (title) + "sch" (composer prefix) → only piece a
    expect(searchPieces(items, noFilter("ave sch")).map((p) => p.id)).toEqual(["a"]);
    expect(searchPieces(items, noFilter("ave xyz"))).toEqual([]);
  });

  it("filters by ensemble and tag", () => {
    expect(searchPieces(items, { query: "", ensemble: "piano", tag: "" }).map((p) => p.id)).toEqual(["c"]);
    expect(searchPieces(items, { query: "", ensemble: "", tag: "natal" }).map((p) => p.id)).toEqual(["b"]);
  });

  it("normalizeText strips accents and lowercases", () => {
    expect(normalizeText("CÂNTICO")).toBe("cantico");
  });

  it("field-scoped terms only match that field", () => {
    expect(searchPieces(items, noFilter("composer:schubert")).map((p) => p.id)).toEqual(["a"]);
    // "natal" as a tag scope hits b's tag, not c.
    expect(searchPieces(items, noFilter("tag:natal")).map((p) => p.id)).toEqual(["b"]);
    // letrista alias → lyricist field, diacritic-insensitive.
    expect(searchPieces(items, noFilter("letrista:scott")).map((p) => p.id)).toEqual(["a"]);
    // lyrics field search.
    expect(searchPieces(items, noFilter("lyrics:aleluia")).map((p) => p.id)).toEqual(["b"]);
  });

  it("quoted phrases match as substrings", () => {
    expect(searchPieces(items, noFilter('"ave maria"')).map((p) => p.id)).toEqual(["a"]);
    expect(searchPieces(items, noFilter('"maria ave"'))).toEqual([]);
  });

  it("negation excludes matches", () => {
    expect(searchPieces(items, noFilter("-natal")).map((p) => p.id)).toEqual(["a", "c"]);
    expect(searchPieces(items, noFilter("-tag:natal")).map((p) => p.id)).toEqual(["a", "c"]);
  });

  it("combines a scoped term with a bare term", () => {
    expect(searchPieces(items, noFilter("composer:jose natal")).map((p) => p.id)).toEqual(["b"]);
  });

  it("an unknown field prefix falls back to a bare search", () => {
    // "hino" isn't a field; treated as a plain term.
    expect(searchPieces(items, noFilter("foo:hino")).map((p) => p.id)).toEqual(["c"]);
  });
});
