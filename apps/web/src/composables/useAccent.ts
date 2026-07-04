/**
 * Accent controller: the user-picked brand colour, persisted to localStorage and
 * reflected as a `data-accent` attribute on <html> (the palettes live in
 * style.css). Module-level state makes this a singleton. `applyAccent()` runs
 * once at startup (main.ts) before mount so the page never flashes the default.
 */
import { ref } from "vue";

export const ACCENTS = ["sky", "violet", "indigo", "emerald", "rose", "teal"] as const;
export type Accent = (typeof ACCENTS)[number];

// Swatch colours (the 500 shade) for the picker UI — outside the brand scale.
export const ACCENT_SWATCH: Record<Accent, string> = {
  sky: "#0ea5e9",
  violet: "#8b5cf6",
  indigo: "#6366f1",
  emerald: "#10b981",
  rose: "#f43f5e",
  teal: "#14b8a6",
};

const STORAGE_KEY = "partituras.accent";

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function detectAccent(): Accent {
  const saved = safeStorage()?.getItem(STORAGE_KEY);
  return ACCENTS.includes(saved as Accent) ? (saved as Accent) : "sky";
}

const accent = ref<Accent>(detectAccent());

export function applyAccent(): void {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-accent", accent.value);
}

function setAccent(next: Accent): void {
  accent.value = next;
  safeStorage()?.setItem(STORAGE_KEY, next);
  applyAccent();
}

export function useAccent() {
  return { accent, accents: ACCENTS, swatch: ACCENT_SWATCH, setAccent };
}
