<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { usePiecesStore } from "@/stores/pieces";
import { uploadAsset, deleteAsset } from "@/api/assets";
import type { PieceDetail, Asset } from "@/types";
import PdfViewer from "@/components/PdfViewer.vue";
import PartPanel from "@/components/PartPanel.vue";
import YouTubeEmbed from "@/components/YouTubeEmbed.vue";
import UploadButton from "@/components/UploadButton.vue";
import ShareManager from "@/components/ShareManager.vue";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const store = usePiecesStore();

const piece = ref<PieceDetail | null>(null);
const busy = ref(false);
const id = computed(() => route.params.id as string);

async function load() {
  piece.value = await store.get(id.value);
}
onMounted(load);

const fullScore = computed(() => piece.value?.assets.find((a) => a.kind === "full_score_pdf") ?? null);
const musicxml = computed(() => piece.value?.assets.find((a) => a.kind === "musicxml") ?? null);
const partAssets = (partId: string): Asset[] => piece.value?.assets.filter((a) => a.partId === partId) ?? [];

async function onUploadFullScore(file: File) {
  busy.value = true;
  try {
    await uploadAsset(id.value, { kind: "full_score_pdf", file });
    await load();
  } finally {
    busy.value = false;
  }
}

async function onDeleteAsset(asset: Asset) {
  busy.value = true;
  try {
    await deleteAsset(asset.id);
    await load();
  } finally {
    busy.value = false;
  }
}

async function onDeletePiece() {
  if (!confirm(t("piece.deleteConfirm"))) return;
  await store.remove(id.value);
  router.push({ name: "library" });
}
</script>

<template>
  <div v-if="piece">
    <!-- Header -->
    <div class="mb-6 flex flex-wrap items-start gap-3">
      <div>
        <h1 class="text-2xl font-bold">{{ piece.title }}</h1>
        <p class="mt-1 text-slate-500">
          <span v-if="piece.composer">{{ piece.composer }}</span>
          <span v-if="piece.arranger"> · {{ t("piece.arranger") }}: {{ piece.arranger }}</span>
          <span class="ml-2 rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            {{ t(`ensemble.${piece.ensembleType}`) }}
          </span>
        </p>
        <div v-if="piece.tags.length" class="mt-2 flex flex-wrap gap-1">
          <span v-for="tag in piece.tags" :key="tag" class="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">{{ tag }}</span>
        </div>
      </div>
      <div class="ml-auto flex gap-2">
        <ShareManager :piece-id="id" />
        <RouterLink :to="{ name: 'piece-edit', params: { id } }" class="rounded-md border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700">{{ t("common.edit") }}</RouterLink>
        <button type="button" class="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950" @click="onDeletePiece">{{ t("common.delete") }}</button>
      </div>
    </div>

    <p v-if="piece.description" class="mb-6 whitespace-pre-line text-sm text-slate-600 dark:text-slate-300">{{ piece.description }}</p>

    <!-- Full score -->
    <section class="mb-8">
      <div class="mb-2 flex items-center gap-2">
        <h2 class="text-lg font-semibold">{{ t("piece.fullScore") }}</h2>
        <UploadButton class="ml-auto" :label="t('asset.uploadPdf')" accept="application/pdf" :busy="busy" @select="onUploadFullScore" />
      </div>
      <div v-if="fullScore" class="flex items-start gap-2">
        <div class="flex-1"><PdfViewer :asset="fullScore" /></div>
        <button type="button" class="text-xs text-red-600 hover:underline" @click="onDeleteAsset(fullScore)">✕</button>
      </div>
      <p v-else class="text-sm text-slate-400">{{ t("asset.noPdf") }}</p>
      <p v-if="musicxml" class="mt-2 text-xs text-slate-400">MusicXML: {{ musicxml.filename }}</p>
    </section>

    <!-- Parts -->
    <section class="mb-8">
      <h2 class="mb-3 text-lg font-semibold">{{ t("piece.parts") }}</h2>
      <div v-if="piece.parts.length" class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <PartPanel
          v-for="part in piece.parts"
          :key="part.id"
          :piece-id="piece.id"
          :part="part"
          :assets="partAssets(part.id)"
          :editable="true"
          @changed="load"
        />
      </div>
      <p v-else class="text-sm text-slate-400">{{ t("piece.noParts") }}</p>
    </section>

    <!-- Full performance -->
    <section v-if="piece.youtubeUrl" class="mb-8">
      <h2 class="mb-3 text-lg font-semibold">{{ t("piece.fullPerformance") }}</h2>
      <YouTubeEmbed :url="piece.youtubeUrl" />
    </section>
  </div>

  <p v-else class="py-12 text-center text-slate-400">{{ t("common.loading") }}</p>
</template>
