<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { usePiecesStore } from "@/stores/pieces";
import type { EnsembleType } from "@/types";
import PieceCard from "@/components/PieceCard.vue";

const { t } = useI18n();
const store = usePiecesStore();

const q = ref("");
const ensemble = ref<EnsembleType | "">("");
const tag = ref("");

let debounce: ReturnType<typeof setTimeout> | undefined;
function reload() {
  clearTimeout(debounce);
  debounce = setTimeout(() => store.fetchList({ q: q.value, ensemble: ensemble.value, tag: tag.value }), 200);
}

watch([q, ensemble, tag], reload);

onMounted(() => {
  store.fetchEnsembles();
  store.fetchList();
});
</script>

<template>
  <div>
    <div class="mb-5 flex flex-wrap items-center gap-3">
      <h1 class="text-xl font-bold">{{ t("library.title") }}</h1>
      <RouterLink
        :to="{ name: 'piece-new' }"
        class="ml-auto rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
      >
        + {{ t("nav.newPiece") }}
      </RouterLink>
    </div>

    <div class="mb-5 flex flex-wrap gap-3">
      <input
        v-model="q"
        type="search"
        :placeholder="t('library.searchPlaceholder')"
        class="min-w-60 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
      />
      <select
        v-model="ensemble"
        class="rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
      >
        <option value="">{{ t("library.filterEnsemble") }}</option>
        <option v-for="e in store.ensembles" :key="e.type" :value="e.type">{{ t(e.labelKey) }}</option>
      </select>
      <input
        v-model="tag"
        type="text"
        :placeholder="t('library.filterTag')"
        class="w-32 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
      />
    </div>

    <p v-if="store.loading" class="text-slate-400">{{ t("common.loading") }}</p>
    <p v-else-if="store.list.length === 0" class="rounded-lg border border-dashed border-slate-300 py-12 text-center text-slate-400 dark:border-slate-700">
      {{ t("library.empty") }}
    </p>
    <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <PieceCard v-for="piece in store.list" :key="piece.id" :piece="piece" />
    </div>
  </div>
</template>
