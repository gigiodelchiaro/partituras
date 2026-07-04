/**
 * Full-backup export / import. A backup is a single `.tar.gz` containing a
 * consistent SQLite snapshot (`db.sqlite`, taken with `VACUUM INTO` so it's safe
 * while the app runs) plus the `uploads/` tree — the same shape as scripts/backup.sh.
 *
 * Import can't safely overwrite the live, open database file, so it stages the
 * restored files under `<dataDir>/.pending-import/` and the process restarts;
 * `applyPendingImport()` (called from db/client.ts before the connection opens)
 * swaps them into place atomically on boot.
 */
import { mkdtemp, mkdir, rename, stat, readFile, cp } from "node:fs/promises";
import { existsSync, renameSync, rmSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { sql, eq, desc } from "drizzle-orm";
import type { DB } from "../db/client.ts";
import { pieces, assets, type AssetKind } from "../db/schema.ts";
import { config } from "./config.ts";

export interface BackupPaths {
  dataDir: string;
  dbPath: string;
  uploadsDir: string;
}

const defaultPaths = (): BackupPaths => ({
  dataDir: config.dataDir,
  dbPath: config.dbPath,
  uploadsDir: config.uploadsDir,
});

const PENDING_DIR = ".pending-import";
const SQLITE_MAGIC = "SQLite format 3\0";

async function run(cmd: string[]): Promise<void> {
  const proc = Bun.spawn(cmd, { stdout: "ignore", stderr: "pipe" });
  const code = await proc.exited;
  if (code !== 0) {
    const err = await new Response(proc.stderr).text();
    throw new Error(`${cmd[0]} exited ${code}: ${err.trim()}`);
  }
}

/**
 * Build a `.tar.gz` backup and return its path on disk (in a temp dir the caller
 * is responsible for cleaning up after streaming it).
 */
export async function createBackupArchive(db: DB, paths: BackupPaths = defaultPaths()): Promise<string> {
  const work = await mkdtemp(join(tmpdir(), "partituras-export-"));
  const snapshot = join(work, "db.sqlite");
  // VACUUM INTO writes a clean, single-file copy (no -wal) — consistent even
  // while the app keeps serving.
  db.$sqlite.exec(`VACUUM INTO '${snapshot.replace(/'/g, "''")}'`);

  const archive = join(work, "backup.tar.gz");
  const args = ["tar", "-czf", archive, "-C", work, "db.sqlite"];
  if (existsSync(paths.uploadsDir)) args.push("-C", paths.dataDir, "uploads");
  await run(args);
  return archive;
}

/**
 * Validate an uploaded backup archive and stage it for the next boot. Throws if
 * the archive is malformed or missing its database.
 */
export async function stageImport(archiveBytes: Uint8Array, paths: BackupPaths = defaultPaths()): Promise<void> {
  await mkdir(paths.dataDir, { recursive: true });
  const tmp = join(paths.dataDir, ".import-tmp");
  rmSync(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });

  try {
    const archivePath = join(tmp, "backup.tar.gz");
    await Bun.write(archivePath, archiveBytes);
    const extract = join(tmp, "extract");
    await mkdir(extract, { recursive: true });
    await run(["tar", "-xzf", archivePath, "-C", extract]);

    const importedDb = join(extract, "db.sqlite");
    if (!existsSync(importedDb)) throw new Error("archive is missing db.sqlite");
    const head = (await readFile(importedDb)).subarray(0, SQLITE_MAGIC.length).toString("binary");
    if (head !== SQLITE_MAGIC) throw new Error("db.sqlite is not a valid SQLite database");

    // Assemble the pending payload, then swap it in atomically (same filesystem).
    const pending = join(paths.dataDir, PENDING_DIR);
    rmSync(pending, { recursive: true, force: true });
    await mkdir(`${pending}.staging`, { recursive: true });
    await rename(importedDb, join(`${pending}.staging`, "db.sqlite"));
    if (existsSync(join(extract, "uploads"))) {
      await cp(join(extract, "uploads"), join(`${pending}.staging`, "uploads"), { recursive: true });
    }
    await rename(`${pending}.staging`, pending);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Apply a previously staged import. Synchronous and dependency-light so it can
 * run at the very top of startup, before the database connection is opened.
 * No-op when there's nothing pending.
 */
export function applyPendingImport(paths: BackupPaths = defaultPaths()): boolean {
  const pending = join(paths.dataDir, PENDING_DIR);
  const importedDb = join(pending, "db.sqlite");
  if (!existsSync(importedDb)) return false;

  // Drop stale WAL/SHM so they can't be replayed onto the new database file.
  rmSync(`${paths.dbPath}-wal`, { force: true });
  rmSync(`${paths.dbPath}-shm`, { force: true });
  mkdirSync(paths.dataDir, { recursive: true });
  renameSync(importedDb, paths.dbPath);

  if (existsSync(join(pending, "uploads"))) {
    rmSync(paths.uploadsDir, { recursive: true, force: true });
    renameSync(join(pending, "uploads"), paths.uploadsDir);
  }
  rmSync(pending, { recursive: true, force: true });
  return true;
}

function dirSize(dir: string): number {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) total += dirSize(full);
    else if (entry.isFile()) total += statSync(full).size;
  }
  return total;
}

export interface StorageStats {
  dbBytes: number;
  uploadsBytes: number;
  pieceCount: number;
  assetCount: number;
  /** Total stored bytes broken down by asset kind. */
  byKind: { kind: AssetKind; count: number; bytes: number }[];
  /** The biggest pieces by total asset bytes (top 10). */
  largestPieces: { id: string; title: string; bytes: number; assetCount: number }[];
}

export async function storageStats(db: DB, paths: BackupPaths = defaultPaths()): Promise<StorageStats> {
  const dbBytes = existsSync(paths.dbPath) ? (await stat(paths.dbPath)).size : 0;
  const sumBytes = sql<number>`coalesce(sum(${assets.sizeBytes}), 0)`;

  const [pieceRows, assetRows, byKind, largestPieces] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(pieces),
    db.select({ count: sql<number>`count(*)` }).from(assets),
    db
      .select({ kind: assets.kind, count: sql<number>`count(*)`, bytes: sumBytes })
      .from(assets)
      .groupBy(assets.kind),
    db
      .select({ id: pieces.id, title: pieces.title, bytes: sumBytes, assetCount: sql<number>`count(${assets.id})` })
      .from(pieces)
      .innerJoin(assets, eq(assets.pieceId, pieces.id))
      .groupBy(pieces.id)
      .orderBy(desc(sumBytes))
      .limit(10),
  ]);

  return {
    dbBytes,
    uploadsBytes: dirSize(paths.uploadsDir),
    pieceCount: pieceRows[0]?.count ?? 0,
    assetCount: assetRows[0]?.count ?? 0,
    byKind,
    largestPieces,
  };
}
