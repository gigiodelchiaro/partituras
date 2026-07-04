<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { Sun, Moon, MonitorSmartphone } from "lucide-vue-next";
import { SUPPORTED_LOCALES, setLocale, type Locale } from "@/i18n";
import { useTheme, type ThemeMode } from "@/composables/useTheme";
import { useAccent } from "@/composables/useAccent";

const { t, locale } = useI18n();
const { mode, setMode } = useTheme();
const { accent, accents, swatch, setAccent } = useAccent();

const themeOptions: { value: ThemeMode; icon: unknown }[] = [
  { value: "light", icon: Sun },
  { value: "dark", icon: Moon },
  { value: "system", icon: MonitorSmartphone },
];
const localeNames: Record<Locale, string> = { "pt-BR": "Português (Brasil)", en: "English" };
</script>

<template>
  <div class="mx-auto max-w-2xl space-y-8">
    <h1 class="text-xl font-bold">{{ t("settings.title") }}</h1>

    <!-- Appearance -->
    <section class="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
      <h2 class="mb-1 font-semibold">{{ t("settings.appearance") }}</h2>
      <p class="mb-4 text-sm text-stone-500">{{ t("settings.themeHint") }}</p>
      <div class="inline-flex rounded-lg border border-stone-300 p-1 dark:border-stone-700">
        <button
          v-for="opt in themeOptions"
          :key="opt.value"
          type="button"
          class="flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium capitalize transition"
          :class="
            mode === opt.value
              ? 'bg-brand-600 text-white'
              : 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800'
          "
          :aria-pressed="mode === opt.value"
          @click="setMode(opt.value)"
        >
          <component :is="opt.icon" class="size-4" /> {{ t(`theme.${opt.value}`) }}
        </button>
      </div>

      <p class="mb-3 mt-5 text-sm text-stone-500">{{ t("settings.accentHint") }}</p>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="a in accents"
          :key="a"
          type="button"
          class="size-8 rounded-full ring-offset-2 ring-offset-white transition hover:scale-110 dark:ring-offset-stone-900"
          :class="accent === a ? 'ring-2 ring-stone-400' : ''"
          :style="{ backgroundColor: swatch[a] }"
          :aria-label="a"
          :aria-pressed="accent === a"
          @click="setAccent(a)"
        />
      </div>
    </section>

    <!-- Language -->
    <section class="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
      <h2 class="mb-1 font-semibold">{{ t("settings.language") }}</h2>
      <p class="mb-4 text-sm text-stone-500">{{ t("settings.languageHint") }}</p>
      <div class="flex flex-col gap-2">
        <label
          v-for="loc in SUPPORTED_LOCALES"
          :key="loc"
          class="flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition"
          :class="
            locale === loc
              ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/40'
              : 'border-stone-200 hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800'
          "
        >
          <input type="radio" name="locale" :value="loc" :checked="locale === loc" class="accent-brand-600" @change="setLocale(loc)" />
          {{ localeNames[loc] }}
        </label>
      </div>
    </section>
  </div>
</template>
