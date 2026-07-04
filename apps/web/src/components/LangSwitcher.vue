<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { SUPPORTED_LOCALES, setLocale, type Locale } from "../i18n";

const { locale } = useI18n();
const labels: Record<Locale, string> = { "pt-BR": "PT", en: "EN" };
</script>

<template>
  <div class="inline-flex overflow-hidden rounded-md border border-stone-300 text-xs dark:border-stone-700">
    <button
      v-for="loc in SUPPORTED_LOCALES"
      :key="loc"
      type="button"
      class="px-2 py-1 font-medium transition-colors"
      :class="locale === loc ? 'bg-brand-600 text-white' : 'bg-transparent hover:bg-stone-100 dark:hover:bg-stone-800'"
      @click="setLocale(loc)"
    >
      {{ labels[loc] }}
    </button>
  </div>
</template>
