/**
 * Part-name aliases: resolve a free-text part label to a canonical voice so that
 * "Contralto" and "Alto" categorise as one across the library. The alias key is
 * the normalised (trimmed, lower-cased) label; a label with no alias row is its
 * own canonical.
 */
import { eq } from "drizzle-orm";
import type { DB } from "../db/client.ts";
import { partAliases } from "../db/schema.ts";

export const normAlias = (s: string) => s.trim().toLowerCase();

/** Load the alias table as a normalised-label → canonical-name map. */
export async function aliasMap(db: DB): Promise<Map<string, string>> {
  const rows = await db.select().from(partAliases);
  return new Map(rows.map((r) => [r.alias, r.canonical]));
}

/** Canonical voice for a label, given a loaded map (falls back to the label). */
export function canonicalOf(map: Map<string, string>, label: string): string {
  return map.get(normAlias(label)) ?? label;
}

/** Upsert one alias → canonical mapping (both trimmed; alias normalised). */
export async function setAlias(db: DB, alias: string, canonical: string): Promise<void> {
  await db
    .insert(partAliases)
    .values({ alias: normAlias(alias), canonical: canonical.trim() })
    .onConflictDoUpdate({ target: partAliases.alias, set: { canonical: canonical.trim() } });
}

export async function deleteAlias(db: DB, alias: string): Promise<void> {
  await db.delete(partAliases).where(eq(partAliases.alias, normAlias(alias)));
}
