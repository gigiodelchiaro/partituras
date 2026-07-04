/**
 * Database client. Wraps a `bun:sqlite` connection in Drizzle.
 *
 * `createDb` is exported so tests can build an isolated in-memory database with
 * the exact same schema/pragmas as production.
 */
import { Database } from "bun:sqlite";
import { drizzle, type BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import * as schema from "./schema.ts";
import { config } from "../lib/config.ts";
import { applyPendingImport } from "../lib/backup.ts";

export type DB = BunSQLiteDatabase<typeof schema> & { $sqlite: Database };

export function createDb(filename: string): DB {
  if (filename !== ":memory:") mkdirSync(dirname(filename), { recursive: true });
  const sqlite = new Database(filename, { create: true });
  // WAL improves concurrent read performance; FKs must be enabled per-connection.
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec("PRAGMA busy_timeout = 5000;");
  const db = drizzle(sqlite, { schema }) as unknown as DB;
  db.$sqlite = sqlite;
  return db;
}

// Apply a pending restore (if any) before the connection opens, so the live
// WAL can never clobber the imported database file.
if (applyPendingImport()) console.log("Applied pending database import.");

/** The application-wide database connection. */
export const db = createDb(config.dbPath);

export { schema };
