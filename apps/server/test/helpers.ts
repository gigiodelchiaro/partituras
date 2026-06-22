/**
 * Test helpers: build a fresh in-memory database with the full schema applied,
 * so each test file runs against an isolated DB identical to production.
 */
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { join } from "node:path";
import { createDb, type DB } from "../src/db/client.ts";
import { FTS_SQL } from "../src/db/schema.ts";

const MIGRATIONS_FOLDER = join(import.meta.dir, "../drizzle");

export function makeTestDb(): DB {
  const db = createDb(":memory:");
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  db.$sqlite.exec(FTS_SQL);
  return db;
}
