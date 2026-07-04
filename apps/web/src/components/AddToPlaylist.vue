<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { ListPlus, Check } from "lucide-vue-next";
import { listPlaylists, createPlaylist, addPlaylistItem } from "@/api/playlists";
import { useNotifications } from "@/stores/notifications";
import { useClickOutside } from "@/composables/useClickOutside";
import { ApiError } from "@/api/client";
import type { PlaylistSummary } from "@/types";
import BaseButton from "@/components/ui/BaseButton.vue";

const props = defineProps<{ pieceId: string }>();
const { t } = useI18n();
const notify = useNotifications();

const root = ref<HTMLElement | null>(null);
const open = ref(false);
const playlists = ref<PlaylistSummary[]>([]);
const newTitle = ref("");
const busy = ref(false);

const msg = (e: unknown) => (e instanceof ApiError ? t(e.code) : t("errors.generic"));

useClickOutside(root, () => (open.value = false), open);

async function toggle() {
  open.value = !open.value;
  if (open.value) {
    try {
      playlists.value = await listPlaylists(props.pieceId);
    } catch (e) {
      notify.error(msg(e));
    }
  }
}

async function addTo(id: string) {
  busy.value = true;
  try {
    await addPlaylistItem(id, props.pieceId);
    notify.success(t("playlist.added"));
    open.value = false;
  } catch (e) {
    notify.error(msg(e));
  } finally {
    busy.value = false;
  }
}

async function createAndAdd() {
  if (!newTitle.value.trim()) return;
  busy.value = true;
  try {
    const pl = await createPlaylist({ title: newTitle.value.trim() });
    await addPlaylistItem(pl.id, props.pieceId);
    newTitle.value = "";
    notify.success(t("playlist.added"));
    open.value = false;
  } catch (e) {
    notify.error(msg(e));
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div ref="root" class="relative">
    <BaseButton variant="secondary" size="sm" @click="toggle">
      <ListPlus class="size-4" /> {{ t("playlist.addTo") }}
    </BaseButton>

    <div v-if="open" class="absolute right-0 z-10 mt-2 w-72 rounded-xl border border-stone-200 bg-white p-4 shadow-lg dark:border-stone-800 dark:bg-stone-900">
      <p class="mb-2 text-xs font-medium uppercase tracking-wide text-stone-500">{{ t("playlist.addToHeading") }}</p>
      <ul class="mb-3 max-h-60 space-y-1 overflow-auto">
        <li v-for="p in playlists" :key="p.id">
          <button
            type="button"
            :disabled="busy || p.containsPiece"
            :title="p.containsPiece ? t('playlist.alreadyAdded') : undefined"
            class="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-stone-100 disabled:opacity-60 disabled:hover:bg-transparent dark:hover:bg-stone-800"
            @click="addTo(p.id)"
          >
            <span class="truncate">{{ p.title }}</span>
            <Check v-if="p.containsPiece" class="size-4 shrink-0 text-emerald-600" />
            <span v-else class="shrink-0 text-xs text-stone-500">{{ p.pieceCount }}</span>
          </button>
        </li>
        <li v-if="playlists.length === 0" class="px-2 py-1.5 text-sm text-stone-500">{{ t("playlist.none") }}</li>
      </ul>

      <div class="flex gap-2 border-t border-stone-200 pt-3 dark:border-stone-800">
        <input
          v-model="newTitle"
          :placeholder="t('playlist.newPlaceholder')"
          class="min-w-0 flex-1 rounded-md border border-stone-300 px-2 py-1.5 text-sm dark:border-stone-700 dark:bg-stone-800"
          @keyup.enter="createAndAdd"
        />
        <BaseButton size="sm" class="shrink-0" :disabled="!newTitle.trim()" :loading="busy" @click="createAndAdd">
          {{ t("playlist.createAndAdd") }}
        </BaseButton>
      </div>
    </div>
  </div>
</template>
