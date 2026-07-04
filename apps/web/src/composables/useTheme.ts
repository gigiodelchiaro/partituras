/**
 * Theme controller: light / dark / system, persisted to localStorage and
 * reflected as a `.dark` class on <html> (see the `dark` variant in style.css).
 * Module-level state makes this a singleton — every caller shares one source of
 * truth. `applyTheme()` is also called once at startup (main.ts) before mount
 * so the page never flashes the wrong colours.
 */
import { computed, ref } from "vue";

export type ThemeMode = "light" | "dark" | "system";

const STORAGE_KEY = "partituras.theme";

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function detectMode(): ThemeMode {
  const saved = safeStorage()?.getItem(STORAGE_KEY);
  return saved === "light" || saved === "dark" || saved === "system" ? saved : "system";
}

const mode = ref<ThemeMode>(detectMode());

function systemPrefersDark(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-color-scheme: dark)").matches;
}

const isDark = computed(() => (mode.value === "system" ? systemPrefersDark() : mode.value === "dark"));

export function applyTheme(): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", isDark.value);
}

function setMode(next: ThemeMode): void {
  mode.value = next;
  safeStorage()?.setItem(STORAGE_KEY, next);
  applyTheme();
}

// React to OS theme changes while in "system" mode.
if (typeof window !== "undefined" && window.matchMedia) {
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (mode.value === "system") applyTheme();
  });
}

export function useTheme() {
  /** Cycle light → dark → system for a single toggle control. */
  function cycle() {
    setMode(mode.value === "light" ? "dark" : mode.value === "dark" ? "system" : "light");
  }
  return { mode, isDark, setMode, cycle, applyTheme };
}
