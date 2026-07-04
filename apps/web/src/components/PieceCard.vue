<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { FileText, AudioLines, FileMusic, File as FileIcon } from "lucide-vue-next";
import type { PieceSummary, AssetKind } from "@/types";

const props = defineProps<{ piece: PieceSummary }>();
const { t } = useI18n();

// Resource badges, in a stable order, only for kinds the piece actually has.
const ICON = { pdf: FileText, audio: AudioLines, musicxml: FileMusic, other: FileIcon };
const resources = computed(() =>
  (["pdf", "audio", "musicxml", "other"] as AssetKind[])
    .filter((k) => props.piece.assetKinds?.includes(k))
    .map((k) => ({ kind: k, icon: ICON[k] })),
);
</script>

<template>
  <RouterLink
    :to="{ name: 'piece', params: { id: piece.id } }"
    class="block rounded-xl border border-stone-200 bg-white p-4 shadow-sm transition hover:border-brand-300 hover:shadow dark:border-stone-800 dark:bg-stone-900"
  >
    <div class="flex items-start justify-between gap-2">
      <h3 class="font-semibold leading-tight">{{ piece.title }}</h3>
      <span class="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-700 dark:bg-brand-950 dark:text-brand-300">
        {{ t(`ensemble.${piece.ensembleType}`) }}
      </span>
    </div>
    <p v-if="piece.composer" class="mt-1 text-sm text-stone-500">{{ piece.composer }}</p>

    <div v-if="piece.tags.length" class="mt-3 flex flex-wrap gap-1">
      <span
        v-for="tag in piece.tags"
        :key="tag"
        class="rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-600 dark:bg-stone-800 dark:text-stone-300"
      >
        {{ tag }}
      </span>
    </div>

    <div class="mt-3 flex items-center gap-3 text-xs text-stone-400">
      <span>{{ piece.partCount }} {{ t("piece.parts").toLowerCase() }}</span>
      <span v-if="resources.length" class="flex items-center gap-2">
        <span v-for="r in resources" :key="r.kind" class="inline-flex items-center" :title="t(`asset.kind.${r.kind}`)">
          <component :is="r.icon" class="size-3.5" />
        </span>
      </span>
    </div>
  </RouterLink>
</template>
