/**
 * vue-i18n setup. pt-BR is the default and fallback locale; the chosen locale is
 * persisted to localStorage and reflected on <html lang> so it survives reloads.
 */
import { createI18n } from "vue-i18n";
import ptBR from "./locales/pt-BR.json";
import en from "./locales/en.json";

export const SUPPORTED_LOCALES = ["pt-BR", "en"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

const STORAGE_KEY = "partituras.locale";
export const DEFAULT_LOCALE: Locale = "pt-BR";

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" && typeof localStorage.getItem === "function" ? localStorage : null;
  } catch {
    return null;
  }
}

function detectLocale(): Locale {
  const saved = safeStorage()?.getItem(STORAGE_KEY);
  if (saved && SUPPORTED_LOCALES.includes(saved as Locale)) return saved as Locale;
  return DEFAULT_LOCALE;
}

export const i18n = createI18n({
  legacy: false,
  locale: detectLocale(),
  fallbackLocale: DEFAULT_LOCALE,
  messages: { "pt-BR": ptBR, en },
});

export function setLocale(locale: Locale) {
  i18n.global.locale.value = locale;
  safeStorage()?.setItem(STORAGE_KEY, locale);
  if (typeof document !== "undefined") document.documentElement.setAttribute("lang", locale);
}

// Apply the detected locale to <html lang> on first load.
if (typeof document !== "undefined") {
  document.documentElement.setAttribute("lang", i18n.global.locale.value);
}
