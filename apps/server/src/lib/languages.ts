/**
 * Supported piece languages. The DB stores the *code* (e.g. "pt-BR", "la"); the
 * UI resolves the human label from the i18n key client-side, so the same code
 * renders as "Português (Brasil)" or "Brazilian Portuguese" per locale. Adding a
 * language is a change here only — like ensembles, never a schema change.
 */
export interface LanguageOption {
  code: string;
  labelKey: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: "pt-BR", labelKey: "language.pt-BR" },
  { code: "en", labelKey: "language.en" },
  { code: "es", labelKey: "language.es" },
  { code: "la", labelKey: "language.la" },
  { code: "it", labelKey: "language.it" },
  { code: "fr", labelKey: "language.fr" },
  { code: "de", labelKey: "language.de" },
  { code: "he", labelKey: "language.he" },
  { code: "other", labelKey: "language.other" },
];

export const LANGUAGE_CODES = LANGUAGES.map((l) => l.code) as [string, ...string[]];
