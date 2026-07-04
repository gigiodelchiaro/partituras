/**
 * Catholic biblical canon (73 books) with the abbreviations used in Brazilian
 * Catholic citations (CNBB style). This is the single source of truth: it backs
 * both the reference picker in the UI (served via /bible-books) and server-side
 * validation of the stored reference string.
 *
 * Stored format: `[Cf. ]<Abbr> <locus>[; <Abbr> <locus>]*`
 *   e.g. "Sl 23,1-6"   "Cf. Mt 5,3-12; Lc 6,20-23"
 * "Cf." (Latin *confer*, "compare") flags a reference that isn't an exact quote.
 */
export interface BibleBook {
  abbr: string;
  name: string;
}

export const BIBLE_BOOKS: BibleBook[] = [
  // Pentateuco
  { abbr: "Gn", name: "Gênesis" },
  { abbr: "Ex", name: "Êxodo" },
  { abbr: "Lv", name: "Levítico" },
  { abbr: "Nm", name: "Números" },
  { abbr: "Dt", name: "Deuteronômio" },
  // Históricos
  { abbr: "Js", name: "Josué" },
  { abbr: "Jz", name: "Juízes" },
  { abbr: "Rt", name: "Rute" },
  { abbr: "1Sm", name: "1 Samuel" },
  { abbr: "2Sm", name: "2 Samuel" },
  { abbr: "1Rs", name: "1 Reis" },
  { abbr: "2Rs", name: "2 Reis" },
  { abbr: "1Cr", name: "1 Crônicas" },
  { abbr: "2Cr", name: "2 Crônicas" },
  { abbr: "Esd", name: "Esdras" },
  { abbr: "Ne", name: "Neemias" },
  { abbr: "Tb", name: "Tobias" },
  { abbr: "Jt", name: "Judite" },
  { abbr: "Est", name: "Ester" },
  { abbr: "1Mc", name: "1 Macabeus" },
  { abbr: "2Mc", name: "2 Macabeus" },
  // Sapienciais
  { abbr: "Jó", name: "Jó" },
  { abbr: "Sl", name: "Salmos" },
  { abbr: "Pr", name: "Provérbios" },
  { abbr: "Ecl", name: "Eclesiastes" },
  { abbr: "Ct", name: "Cântico dos Cânticos" },
  { abbr: "Sb", name: "Sabedoria" },
  { abbr: "Eclo", name: "Eclesiástico" },
  // Proféticos
  { abbr: "Is", name: "Isaías" },
  { abbr: "Jr", name: "Jeremias" },
  { abbr: "Lm", name: "Lamentações" },
  { abbr: "Br", name: "Baruc" },
  { abbr: "Ez", name: "Ezequiel" },
  { abbr: "Dn", name: "Daniel" },
  { abbr: "Os", name: "Oseias" },
  { abbr: "Jl", name: "Joel" },
  { abbr: "Am", name: "Amós" },
  { abbr: "Ab", name: "Abdias" },
  { abbr: "Jn", name: "Jonas" },
  { abbr: "Mq", name: "Miqueias" },
  { abbr: "Na", name: "Naum" },
  { abbr: "Hab", name: "Habacuc" },
  { abbr: "Sf", name: "Sofonias" },
  { abbr: "Ag", name: "Ageu" },
  { abbr: "Zc", name: "Zacarias" },
  { abbr: "Ml", name: "Malaquias" },
  // Novo Testamento
  { abbr: "Mt", name: "Mateus" },
  { abbr: "Mc", name: "Marcos" },
  { abbr: "Lc", name: "Lucas" },
  { abbr: "Jo", name: "João" },
  { abbr: "At", name: "Atos dos Apóstolos" },
  { abbr: "Rm", name: "Romanos" },
  { abbr: "1Cor", name: "1 Coríntios" },
  { abbr: "2Cor", name: "2 Coríntios" },
  { abbr: "Gl", name: "Gálatas" },
  { abbr: "Ef", name: "Efésios" },
  { abbr: "Fl", name: "Filipenses" },
  { abbr: "Cl", name: "Colossenses" },
  { abbr: "1Ts", name: "1 Tessalonicenses" },
  { abbr: "2Ts", name: "2 Tessalonicenses" },
  { abbr: "1Tm", name: "1 Timóteo" },
  { abbr: "2Tm", name: "2 Timóteo" },
  { abbr: "Tt", name: "Tito" },
  { abbr: "Fm", name: "Filêmon" },
  { abbr: "Hb", name: "Hebreus" },
  { abbr: "Tg", name: "Tiago" },
  { abbr: "1Pd", name: "1 Pedro" },
  { abbr: "2Pd", name: "2 Pedro" },
  { abbr: "1Jo", name: "1 João" },
  { abbr: "2Jo", name: "2 João" },
  { abbr: "3Jo", name: "3 João" },
  { abbr: "Jd", name: "Judas" },
  { abbr: "Ap", name: "Apocalipse" },
];

const ABBRS = new Set(BIBLE_BOOKS.map((b) => b.abbr));

/** A locus is chapter[,verses] with ranges/lists: 23 · 3,16 · 5,3-12 · 5,3.10 */
const LOCUS_RE = /^[0-9]+(?:[.,\-–][0-9]+)*$/;

/**
 * True when the reference is empty or a well-formed Catholic citation:
 * an optional "Cf. " prefix, then one or more "<Abbr> <locus>" parts separated
 * by "; ", with every abbreviation in the canon.
 */
export function isValidBiblicalReference(raw: string): boolean {
  const s = raw.trim();
  if (!s) return true;
  const body = s.replace(/^Cf\.\s+/i, "");
  const parts = body.split(/;\s*/).map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return false;
  return parts.every((part) => {
    const sp = part.indexOf(" ");
    if (sp < 1) return false;
    const abbr = part.slice(0, sp);
    const locus = part.slice(sp + 1).trim();
    return ABBRS.has(abbr) && LOCUS_RE.test(locus);
  });
}
