import { describe, it, expect, beforeEach } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createApp } from "../src/app.ts";
import { createDb } from "../src/db/client.ts";
import { createBackupArchive, stageImport, applyPendingImport } from "../src/lib/backup.ts";
import { makeTestDb, makeUser, req, loginAs, body } from "./helpers.ts";

let db: ReturnType<typeof makeTestDb>;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  db = makeTestDb();
  app = createApp(db);
  await makeUser(db, { email: "admin@example.com", password: "password1", role: "admin" });
  await makeUser(db, { email: "member@example.com", password: "password1", role: "member" });
});

describe("admin maintenance routes (admin only)", () => {
  it("rejects anonymous and non-admin callers", async () => {
    expect((await req(app, "/api/admin/storage")).status).toBe(401);

    const member = await loginAs(app, "member@example.com", "password1");
    expect((await req(app, "/api/admin/storage", { cookie: member })).status).toBe(403);
    expect((await req(app, "/api/admin/export", { cookie: member })).status).toBe(403);
    expect((await req(app, "/api/admin/import", { method: "POST", cookie: member })).status).toBe(403);
  });

  it("returns storage stats for an admin", async () => {
    const cookie = await loginAs(app, "admin@example.com", "password1");
    const res = await req(app, "/api/admin/storage", { cookie });
    expect(res.status).toBe(200);
    const stats = await body(res);
    expect(stats).toHaveProperty("dbBytes");
    expect(stats).toHaveProperty("uploadsBytes");
    expect(stats.pieceCount).toBe(0);
    expect(stats.assetCount).toBe(0);
    expect(stats.byKind).toEqual([]);
    expect(stats.largestPieces).toEqual([]);
  });

  it("streams a gzip backup archive for an admin", async () => {
    const cookie = await loginAs(app, "admin@example.com", "password1");
    const res = await req(app, "/api/admin/export", { cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("gzip");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes[0]).toBe(0x1f); // gzip magic
    expect(bytes[1]).toBe(0x8b);
  });
});

describe("backup export → import round-trip", () => {
  it("packs db + uploads and restores them via the pending-import swap", async () => {
    // Source data: a real on-disk db + an uploads tree.
    const src = mkdtempSync(join(tmpdir(), "pt-src-"));
    const srcPaths = { dataDir: src, dbPath: join(src, "db.sqlite"), uploadsDir: join(src, "uploads") };
    const srcDb = createDb(srcPaths.dbPath);
    mkdirSync(join(srcPaths.uploadsDir, "piece1"), { recursive: true });
    writeFileSync(join(srcPaths.uploadsDir, "piece1", "score.pdf"), "PDFDATA");

    const archive = await createBackupArchive(srcDb, srcPaths);
    const bytes = new Uint8Array(await readFile(archive));
    expect(bytes[0]).toBe(0x1f); // gzip

    // Restore into a fresh, empty data dir.
    const dest = mkdtempSync(join(tmpdir(), "pt-dest-"));
    const destPaths = { dataDir: dest, dbPath: join(dest, "db.sqlite"), uploadsDir: join(dest, "uploads") };

    await stageImport(bytes, destPaths);
    expect(existsSync(join(dest, ".pending-import", "db.sqlite"))).toBe(true);

    expect(applyPendingImport(destPaths)).toBe(true);
    expect(existsSync(destPaths.dbPath)).toBe(true);
    expect(readFileSync(join(destPaths.uploadsDir, "piece1", "score.pdf"), "utf8")).toBe("PDFDATA");
    expect(existsSync(join(dest, ".pending-import"))).toBe(false);

    // Idempotent: nothing pending the second time.
    expect(applyPendingImport(destPaths)).toBe(false);
  });

  it("rejects a non-SQLite archive", async () => {
    const dest = mkdtempSync(join(tmpdir(), "pt-bad-"));
    const destPaths = { dataDir: dest, dbPath: join(dest, "db.sqlite"), uploadsDir: join(dest, "uploads") };
    // A valid gzip/tar but with the wrong contents.
    const junk = mkdtempSync(join(tmpdir(), "pt-junk-"));
    writeFileSync(join(junk, "db.sqlite"), "not a database");
    const proc = Bun.spawn(["tar", "-czf", join(junk, "a.tgz"), "-C", junk, "db.sqlite"]);
    await proc.exited;
    const bytes = new Uint8Array(await readFile(join(junk, "a.tgz")));
    await expect(stageImport(bytes, destPaths)).rejects.toThrow();
  });
});
