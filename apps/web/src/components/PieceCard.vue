<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { PieceSummary } from "@/types";

defineProps<{ piece: PieceSummary }>();
const { t } = useI18n();
</script>

<template>
  <RouterLink
    :to="{ name: 'piece', params: { id: piece.id } }"
    class="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-300 hover:shadow dark:border-slate-800 dark:bg-slate-900"
  >
    <div class="flex items-start justify-between gap-2">
      <h3 class="font-semibold leading-tight">{{ piece.title }}</h3>
      <span class="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
        {{ t(`ensemble.${piece.ensembleType}`) }}
      </span>
    </div>
    <p v-if="piece.composer" class="mt-1 text-sm text-slate-500">{{ piece.composer }}</p>

    <div v-if="piece.tags.length" class="mt-3 flex flex-wrap gap-1">
      <span
        v-for="tag in piece.tags"
        :key="tag"
        class="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300"
      >
        {{ tag }}
      </span>
    </div>

    <p class="mt-3 text-xs text-slate-400">
      {{ piece.partCount }} {{ t("piece.parts").toLowerCase() }}
    </p>
  </RouterLink>
</template>
