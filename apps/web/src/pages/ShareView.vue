<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { viewShare, unlockShare, shareAssetUrl } from "@/api/shares";
import { ApiError } from "@/api/client";
import type { PieceDetail, Asset } from "@/types";
import PdfViewer from "@/components/PdfViewer.vue";
import AudioPlayer from "@/components/AudioPlayer.vue";
import YouTubeEmbed from "@/components/YouTubeEmbed.vue";
import LangSwitcher from "@/components/LangSwitcher.vue";

const { t } = useI18n();
const route = useRoute();
const token = route.params.token as string;

const piece = ref<PieceDetail | null>(null);
const requiresPassword = ref(false);
const password = ref("");
const error = ref("");
const notFound = ref(false);
const loading = ref(true);

const fullScore = computed(() => piece.value?.assets.find((a) => a.kind === "full_score_pdf") ?? null);
const partAssets = (partId: string): Asset[] => piece.value?.assets.filter((a) => a.partId === partId) ?? [];
const partPdf = (partId: string) => partAssets(partId).find((a) => a.kind === "part_pdf") ?? null;
const partAudio = (partId: string) => partAssets(partId).find((a) => a.kind === "part_audio") ?? null;
const urlFor = (asset: Asset) => shareAssetUrl(token, asset.id);

onMounted(async () => {
  try {
    const res = await viewShare(token);
    requiresPassword.value = res.requiresPassword;
    piece.value = res.piece ?? null;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound.value = true;
    else error.value = t("errors.generic");
  } finally {
    loading.value = false;
  }
});

async function submitPassword() {
  error.value = "";
  try {
    const res = await unlockShare(token, password.value);
    piece.value = res.piece ?? null;
    requiresPassword.value = false;
  } catch (e) {
    error.value = e instanceof ApiError ? t(e.code) : t("errors.generic");
  }
}
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <div class="mb-6 flex items-center justify-between">
      <span class="text-lg font-bold text-indigo-600">{{ t("app.name") }}</span>
      <LangSwitcher />
    </div>

    <p v-if="loading" class="py-12 text-center text-slate-400">{{ t("common.loading") }}</p>

    <p v-else-if="notFound" class="py-12 text-center text-slate-400">{{ t("errors.notFound") }}</p>

    <!-- Password gate -->
    <form v-else-if="requiresPassword" class="mx-auto max-w-sm space-y-3 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900" @submit.prevent="submitPassword">
      <p class="text-sm text-slate-600 dark:text-slate-300">{{ t("share.enterPassword") }}</p>
      <input v-model="password" type="password" required class="w-full rounded-md border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
      <p v-if="error" class="text-sm text-red-600">{{ error }}</p>
      <button type="submit" class="w-full rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700">{{ t("common.confirm") }}</button>
    </form>

    <!-- Piece (read-only) -->
    <div v-else-if="piece">
      <h1 class="text-2xl font-bold">{{ piece.title }}</h1>
      <p v-if="piece.composer" class="mt-1 text-slate-500">{{ piece.composer }}</p>

      <section v-if="fullScore" class="mt-6">
        <h2 class="mb-2 text-lg font-semibold">{{ t("piece.fullScore") }}</h2>
        <PdfViewer :asset="fullScore" :url="urlFor(fullScore)" />
      </section>

      <section v-if="piece.parts.length" class="mt-6">
        <h2 class="mb-3 text-lg font-semibold">{{ t("piece.parts") }}</h2>
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div v-for="part in piece.parts" :key="part.id" class="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <h4 class="mb-3 font-semibold">{{ part.label }}</h4>
            <PdfViewer v-if="partPdf(part.id)" :asset="partPdf(part.id)!" :url="urlFor(partPdf(part.id)!)" class="mb-3" />
            <p v-else class="mb-3 text-sm text-slate-400">{{ t("asset.noPdf") }}</p>
            <AudioPlayer v-if="partAudio(part.id)" :asset="partAudio(part.id)!" :url="urlFor(partAudio(part.id)!)" />
            <p v-else class="text-sm text-slate-400">{{ t("asset.noAudio") }}</p>
          </div>
        </div>
      </section>

      <section v-if="piece.youtubeUrl" class="mt-6">
        <h2 class="mb-3 text-lg font-semibold">{{ t("piece.fullPerformance") }}</h2>
        <YouTubeEmbed :url="piece.youtubeUrl" />
      </section>
    </div>
  </div>
</template>
