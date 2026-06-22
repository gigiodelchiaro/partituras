import { describe, it, expect } from "bun:test";
import { createApp } from "../src/app.ts";
import { makeTestDb, body } from "./helpers.ts";

describe("scaffold", () => {
  it("serves a healthy /api/health", async () => {
    const app = createApp();
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    expect(await body(res)).toMatchObject({ ok: true, name: "partituras" });
  });

  it("builds an in-memory db with the FTS index", () => {
    const db = makeTestDb();
    const tables = db.$sqlite
      .query("select name from sqlite_master where type='table'")
      .all()
      .map((r: any) => r.name);
    expect(tables).toContain("pieces");
    expect(tables).toContain("pieces_fts");
  });
});
