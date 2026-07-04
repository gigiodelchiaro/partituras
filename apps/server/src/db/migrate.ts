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
  ensureFtsIndex(db);
}

/**
 * Create the FTS5 table, or rebuild it when its column set is stale (e.g. after
 * lyrics/biblical_reference were added). FTS5 can't ALTER columns, so we drop and
 * reindex from the base tables — safe because the index is fully derived data.
 */
function ensureFtsIndex(db: DB): void {
  const cols = db.$sqlite.query("PRAGMA table_info('pieces_fts')").all() as { name: string }[];
  const stale = cols.length > 0 && !cols.some((c) => c.name === "lyricist");
  if (stale) db.$sqlite.exec("DROP TABLE pieces_fts;");
  db.$sqlite.exec(FTS_SQL);
  if (stale) {
    db.$sqlite.exec(`
      INSERT INTO pieces_fts (piece_id, title, composer, arranger, lyricist, description, lyrics, biblical_reference, tags_text)
      SELECT p.id, p.title, COALESCE(p.composer, ''), COALESCE(p.arranger, ''), COALESCE(p.lyricist, ''), COALESCE(p.description, ''),
             COALESCE(p.lyrics, ''), COALESCE(p.biblical_reference, ''),
             COALESCE((SELECT group_concat(t.name, ' ') FROM piece_tags pt
                       JOIN tags t ON t.id = pt.tag_id WHERE pt.piece_id = p.id), '')
      FROM pieces p;
    `);
  }
}

if (import.meta.main) {
  runMigrations();
  console.log("Migrations applied.");
}
