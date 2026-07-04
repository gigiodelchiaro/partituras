<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { ListMusic, Trash2 } from "lucide-vue-next";
import { listPlaylists, createPlaylist, deletePlaylist } from "@/api/playlists";
import { useNotifications } from "@/stores/notifications";
import { confirm } from "@/composables/useConfirm";
import { ApiError } from "@/api/client";
import type { PlaylistSummary } from "@/types";
import BaseButton from "@/components/ui/BaseButton.vue";
import IconButton from "@/components/ui/IconButton.vue";

const { t } = useI18n();
const notify = useNotifications();

const playlists = ref<PlaylistSummary[]>([]);
const loading = ref(true);
const title = ref("");
const busy = ref(false);

const msg = (e: unknown) => (e instanceof ApiError ? t(e.code) : t("errors.generic"));

async function load() {
  loading.value = true;
  try {
    playlists.value = await listPlaylists();
  } catch (e) {
    notify.error(msg(e));
  } finally {
    loading.value = false;
  }
}
onMounted(load);

async function create() {
  if (!title.value.trim()) return;
  busy.value = true;
  try {
    const pl = await createPlaylist({ title: title.value.trim() });
    playlists.value.unshift({ ...pl, pieceCount: 0 });
    title.value = "";
  } catch (e) {
    notify.error(msg(e));
  } finally {
    busy.value = false;
  }
}

async function onDelete(p: PlaylistSummary) {
  if (!(await confirm({ title: t("playlist.deleteConfirm"), danger: true, confirmLabel: t("common.delete") }))) return;
  try {
    await deletePlaylist(p.id);
    playlists.value = playlists.value.filter((x) => x.id !== p.id);
    notify.success(t("playlist.deleted"));
  } catch (e) {
    notify.error(msg(e));
  }
}
</script>

<template>
  <div class="mx-auto max-w-2xl">
    <h1 class="mb-5 text-xl font-bold">{{ t("playlist.title") }}</h1>

    <div class="mb-6 flex gap-2">
      <input
        v-model="title"
        :placeholder="t('playlist.newPlaceholder')"
        class="flex-1 rounded-md border border-stone-300 px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-800"
        @keyup.enter="create"
      />
      <BaseButton :loading="busy" @click="create">{{ t("playlist.create") }}</BaseButton>
    </div>

    <p v-if="loading" class="py-8 text-center text-stone-500">{{ t("common.loading") }}</p>
    <p v-else-if="playlists.length === 0" class="py-8 text-center text-stone-500">{{ t("playlist.empty") }}</p>
    <ul v-else class="divide-y divide-stone-200 rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
      <li v-for="p in playlists" :key="p.id" class="flex items-center gap-1 pr-2">
        <RouterLink :to="{ name: 'playlist', params: { id: p.id } }" class="flex flex-1 items-center gap-3 px-4 py-3 hover:bg-stone-50 dark:hover:bg-stone-800/50">
          <ListMusic class="size-4 shrink-0 text-stone-400" />
          <span class="flex-1 truncate font-medium">{{ p.title }}</span>
          <span class="shrink-0 text-sm text-stone-500">{{ t("playlist.pieceCount", { n: p.pieceCount }) }}</span>
        </RouterLink>
        <IconButton :label="t('common.delete')" variant="danger" size="sm" @click="onDelete(p)"><Trash2 class="size-4" /></IconButton>
      </li>
    </ul>
  </div>
</template>
