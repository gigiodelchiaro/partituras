import type { PieceSummary } from "@/types";

/**
 * Pure, in-memory catalog search — runs on every keystroke with no network.
 * Diacritic-insensitive, so "jose" matches "José" and "cantico" matches "cântico".
 *
 * Query language (all terms AND-combined):
 *   ave maria            bare terms, prefix-matched across all fields
 *   composer:bach        field-scoped (composer/arranger/lyricist|letrista/title/
 *                        lyrics|letra/tag/reference|ref/description)
 *   "ave maria"          quoted phrase (substring), bare or field-scoped
 *   -natal  -tag:natal   negation (exclude matches)
 *
 * ponytail: parser + prefix/substring matching, still client-side and instant
 * (see [[partituras-library-ux]]). Deferred: fuzzy/typo tolerance (Fuse.js),
 * AND/OR/grouping operators, server-side lyrics snippets, saved searches.
 */

export interface LibraryFilters {
  query: string;
  ensemble: string; // "" = all
  tag: string; // "" = all
}

/** Lowercase + strip diacritics (NFC→NFD, drop combining marks). */
export function normalizeText(s: string): string {
  return s.normalize("NFC").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const tokens = (s: string): string[] => normalizeText(s).split(/[^a-z0-9]+/).filter(Boolean);

// Field name (incl. pt-BR aliases) → the piece text it searches.
const FIELDS: Record<string, (p: PieceSummary) => string> = {
  title: (p) => p.title,
  composer: (p) => p.composer ?? "",
  arranger: (p) => p.arranger ?? "",
  lyricist: (p) => p.lyricist ?? "",
  letrista: (p) => p.lyricist ?? "",
  lyrics: (p) => p.lyrics ?? "",
  letra: (p) => p.lyrics ?? "",
  reference: (p) => p.biblicalReference ?? "",
  ref: (p) => p.biblicalReference ?? "",
  description: (p) => p.description ?? "",
  tag: (p) => p.tags.join(" "),
  tags: (p) => p.tags.join(" "),
};

// Everything bare terms search over (mirrors the server FTS fields).
const haystack = (p: PieceSummary): string =>
  [p.title, p.composer, p.arranger, p.lyricist, p.description, p.lyrics, p.biblicalReference, ...p.tags]
    .filter(Boolean)
    .join(" ");

interface Term {
  negate: boolean;
  field?: string;
  value: string;
  phrase: boolean;
}

/** Split a query into terms, honouring `field:`, `"quoted phrases"` and `-` negation. */
export function parseQuery(q: string): Term[] {
  const terms: Term[] = [];
  const re = /(-)?(?:([a-zA-Z]+):)?(?:"([^"]*)"|([^\s"]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(q))) {
    const [, neg, rawField, quoted, bare] = m;
    const value = quoted ?? bare ?? "";
    if (!value) continue;
    // Unknown field prefix → treat the value as a plain bare term.
    const field = rawField && FIELDS[rawField.toLowerCase()] ? rawField.toLowerCase() : undefined;
    terms.push({ negate: !!neg, field, value, phrase: quoted !== undefined });
  }
  return terms;
}

function termMatches(p: PieceSummary, term: Term): boolean {
  const norm = normalizeText(term.value);
  if (!norm) return true; // empty term (e.g. lone `-`) matches nothing to exclude
  const source = term.field ? FIELDS[term.field]!(p) : haystack(p);
  if (term.phrase) return normalizeText(source).includes(norm);
  // Bare word: prefix-match against any token of the source text.
  return tokens(source).some((tok) => tok.startsWith(norm));
}

export function searchPieces(items: PieceSummary[], f: LibraryFilters): PieceSummary[] {
  const terms = parseQuery(f.query);
  return items.filter((p) => {
    if (f.ensemble && p.ensembleType !== f.ensemble) return false;
    if (f.tag && !p.tags.includes(f.tag)) return false;
    return terms.every((term) => termMatches(p, term) !== term.negate);
  });
}
