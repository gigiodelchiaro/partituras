<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { Plus, LibraryBig, X } from "lucide-vue-next";
import { usePiecesStore } from "@/stores/pieces";
import { ApiError } from "@/api/client";
import { useNotifications } from "@/stores/notifications";
import type { EnsembleType, AssetKind } from "@/types";
import { searchPieces } from "@/lib/pieceSearch";
import PieceCard from "@/components/PieceCard.vue";
import PieceCardSkeleton from "@/components/ui/PieceCardSkeleton.vue";
import BaseButton from "@/components/ui/BaseButton.vue";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const store = usePiecesStore();
const notify = useNotifications();

// Filters initialise from the URL query so a filtered view survives refresh and
// can be bookmarked/shared.
const q = ref((route.query.q as string) ?? "");
const ensemble = ref<EnsembleType | "">((route.query.ensemble as EnsembleType) ?? "");
const tag = ref((route.query.tag as string) ?? "");
const resource = ref<AssetKind | "">((route.query.res as AssetKind) ?? "");
const voice = ref((route.query.voice as string) ?? "");
const sort = ref((route.query.sort as string) || "new");
const searchInput = ref<HTMLInputElement | null>(null);

const msg = (e: unknown) => (e instanceof ApiError ? t(e.code) : t("errors.generic"));

const allTags = computed(() => [...new Set(store.list.flatMap((p) => p.tags))].sort((a, b) => a.localeCompare(b)));
const allVoices = computed(() => [...new Set(store.list.flatMap((p) => p.voices ?? []))].sort((a, b) => a.localeCompare(b)));
const hasFilters = computed(() => !!(q.value || ensemble.value || tag.value || resource.value || voice.value));

// The catalog loads once; filtering + sorting happen in memory — no network.
const results = computed(() => {
  let r = searchPieces(store.list, { query: q.value, ensemble: ensemble.value, tag: tag.value });
  if (resource.value) r = r.filter((p) => p.assetKinds?.includes(resource.value as AssetKind));
  if (voice.value) r = r.filter((p) => p.voices?.includes(voice.value));
  if (sort.value === "title") r = [...r].sort((a, b) => a.title.localeCompare(b.title));
  else if (sort.value === "composer") r = [...r].sort((a, b) => (a.composer ?? "").localeCompare(b.composer ?? ""));
  return r;
});

watch([q, ensemble, tag, resource, voice, sort], ([qv, ev, tv, rv, vv, sv]) => {
  router.replace({
    query: {
      ...(qv ? { q: qv } : {}),
      ...(ev ? { ensemble: ev } : {}),
      ...(tv ? { tag: tv } : {}),
      ...(rv ? { res: rv } : {}),
      ...(vv ? { voice: vv } : {}),
      ...(sv && sv !== "new" ? { sort: sv } : {}),
    },
  });
});

function clearFilters() {
  q.value = "";
  ensemble.value = "";
  tag.value = "";
  resource.value = "";
  voice.value = "";
}

// `/` focuses search from anywhere; Esc clears it while focused.
function onKey(e: KeyboardEvent) {
  const el = e.target as HTMLElement;
  const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(el?.tagName);
  if (e.key === "/" && !typing) {
    e.preventDefault();
    searchInput.value?.focus();
  } else if (e.key === "Escape" && el === searchInput.value) {
    q.value = "";
  }
}

onMounted(async () => {
  window.addEventListener("keydown", onKey);
  store.fetchEnsembles().catch(() => {});
  try {
    await store.fetchList();
  } catch (e) {
    notify.error(msg(e));
  }
});
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));
</script>

<template>
  <div>
    <h1 class="mb-5 text-xl font-bold">{{ t("library.title") }}</h1>

    <div class="mb-3 flex flex-wrap gap-3">
      <input
        ref="searchInput"
        v-model="q"
        type="search"
        :placeholder="t('library.searchPlaceholder')"
        class="min-w-60 flex-1 rounded-md border border-stone-300 px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-800"
      />
      <select v-model="ensemble" class="rounded-md border border-stone-300 px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-800">
        <option value="">{{ t("library.filterEnsemble") }}</option>
        <option v-for="e in store.ensembles" :key="e.type" :value="e.type">{{ t(e.labelKey) }}</option>
      </select>
      <select v-model="tag" class="rounded-md border border-stone-300 px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-800">
        <option value="">{{ t("library.allTags") }}</option>
        <option v-for="tg in allTags" :key="tg" :value="tg">{{ tg }}</option>
      </select>
      <select v-model="resource" class="rounded-md border border-stone-300 px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-800">
        <option value="">{{ t("library.anyResource") }}</option>
        <option value="pdf">{{ t("asset.kind.pdf") }}</option>
        <option value="audio">{{ t("asset.kind.audio") }}</option>
        <option value="musicxml">{{ t("asset.kind.musicxml") }}</option>
      </select>
      <select v-if="allVoices.length" v-model="voice" class="rounded-md border border-stone-300 px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-800">
        <option value="">{{ t("library.anyVoice") }}</option>
        <option v-for="v in allVoices" :key="v" :value="v">{{ v }}</option>
      </select>
      <select v-model="sort" class="rounded-md border border-stone-300 px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-800">
        <option value="new">{{ t("library.sortNewest") }}</option>
        <option value="title">{{ t("library.sortTitle") }}</option>
        <option value="composer">{{ t("library.sortComposer") }}</option>
      </select>
    </div>

    <div v-if="!store.loading && store.list.length > 0" class="mb-4 flex items-center gap-3 text-sm text-stone-500">
      <span>{{ t("library.resultCount", { n: results.length, total: store.list.length }) }}</span>
      <button v-if="hasFilters" type="button" class="inline-flex items-center gap-1 text-brand-600 hover:underline dark:text-brand-400" @click="clearFilters">
        <X class="size-3.5" /> {{ t("library.clearFilters") }}
      </button>
    </div>

    <div v-if="store.loading" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <PieceCardSkeleton v-for="n in 6" :key="n" />
    </div>
    <div
      v-else-if="store.list.length === 0"
      class="flex flex-col items-center gap-3 rounded-xl border border-dashed border-stone-300 py-14 text-center dark:border-stone-700"
    >
      <LibraryBig class="size-10 text-stone-300 dark:text-stone-600" />
      <p class="text-stone-500">{{ t("library.empty") }}</p>
      <BaseButton size="sm" :to="{ name: 'piece-new' }">
        <Plus class="size-4" /> {{ t("library.addFirst") }}
      </BaseButton>
    </div>
    <p v-else-if="results.length === 0" class="py-14 text-center text-stone-500">{{ t("library.noResults") }}</p>
    <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <PieceCard v-for="piece in results" :key="piece.id" :piece="piece" />
    </div>
  </div>
</template>
