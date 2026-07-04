<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { viewShare, unlockShare } from "@/api/shares";
import { ApiError } from "@/api/client";
import type { PieceDetail, PlaylistDetail } from "@/types";
import SharePiece from "@/components/SharePiece.vue";

const { t } = useI18n();
const route = useRoute();
const token = route.params.token as string;

const piece = ref<PieceDetail | null>(null);
const playlist = ref<PlaylistDetail | null>(null);
const requiresPassword = ref(false);
const password = ref("");
const error = ref("");
const notFound = ref(false);
const loading = ref(true);

function apply(res: { piece?: PieceDetail; playlist?: PlaylistDetail }) {
  piece.value = res.piece ?? null;
  playlist.value = res.playlist ?? null;
}

onMounted(async () => {
  try {
    const res = await viewShare(token);
    requiresPassword.value = res.requiresPassword;
    apply(res);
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
    apply(res);
    requiresPassword.value = false;
  } catch (e) {
    error.value = e instanceof ApiError ? t(e.code) : t("errors.generic");
  }
}
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <header class="mb-6 border-b border-stone-200 pb-3 dark:border-stone-800">
      <span class="text-lg font-bold text-brand-600 dark:text-brand-400">{{ t("app.name") }}</span>
    </header>

    <p v-if="loading" class="py-12 text-center text-stone-500">{{ t("common.loading") }}</p>

    <p v-else-if="notFound" class="py-12 text-center text-stone-500">{{ t("errors.notFound") }}</p>

    <!-- Password gate -->
    <form v-else-if="requiresPassword" class="mx-auto max-w-sm space-y-3 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900" @submit.prevent="submitPassword">
      <p class="text-sm text-stone-600 dark:text-stone-300">{{ t("share.enterPassword") }}</p>
      <input v-model="password" type="password" required class="w-full rounded-md border border-stone-300 px-3 py-2 dark:border-stone-700 dark:bg-stone-800" />
      <p v-if="error" class="text-sm text-red-600">{{ error }}</p>
      <button type="submit" class="w-full rounded-md bg-brand-600 px-4 py-2 font-medium text-white hover:bg-brand-700">{{ t("common.confirm") }}</button>
    </form>

    <!-- Single piece -->
    <SharePiece v-else-if="piece" :piece="piece" :token="token" />

    <!-- Playlist: each piece rendered in order -->
    <div v-else-if="playlist">
      <h1 class="mb-1 text-2xl font-bold">{{ playlist.title }}</h1>
      <p class="mb-8 text-sm text-stone-500">{{ t("playlist.pieceCount", { n: playlist.pieces.length }) }}</p>
      <div class="space-y-10">
        <SharePiece v-for="p in playlist.pieces" :key="p.id" :piece="p" :token="token" />
      </div>
    </div>
  </div>
</template>
