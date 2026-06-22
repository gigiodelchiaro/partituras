/**
 * Applies Drizzle table migrations, then the FTS5 virtual-table SQL that Drizzle
 * can't express. Safe to run repeatedly. Used at startup and by `db:migrate`.
 */
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { join } from "node:path";
import type { DB } from "./client.ts";
import { db as defaultDb } from "./client.ts";
import { FTS_SQL } from "./schema.ts";

const MIGRATIONS_FOLDER = join(import.meta.dir, "../../drizzle");

export function runMigrations(db: DB = defaultDb): void {
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  db.$sqlite.exec(FTS_SQL);
}

if (import.meta.main) {
  runMigrations();
  console.log("Migrations applied.");
}
