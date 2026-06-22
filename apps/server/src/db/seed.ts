/** CLI: apply migrations then bootstrap the first admin. Run via `bun run seed`. */
import { runMigrations } from "./migrate.ts";
import { ensureFirstAdmin } from "../lib/bootstrap.ts";
import { db } from "./client.ts";

runMigrations();
await ensureFirstAdmin(db);
console.log("Seed complete.");
