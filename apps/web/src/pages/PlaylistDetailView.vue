<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { ChevronUp, ChevronDown, Trash2, Pencil, Check, GripVertical, Plus, Search } from "lucide-vue-next";
import { getPlaylist, updatePlaylist, deletePlaylist, removePlaylistItem, reorderPlaylist, addPlaylistItem } from "@/api/playlists";
import { useNotifications } from "@/stores/notifications";
import { usePiecesStore } from "@/stores/pieces";
import { searchPieces } from "@/lib/pieceSearch";
import { confirm } from "@/composables/useConfirm";
import { ApiError } from "@/api/client";
import type { PlaylistDetail } from "@/types";
import ShareManager from "@/components/ShareManager.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import IconButton from "@/components/ui/IconButton.vue";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const notify = useNotifications();
const store = usePiecesStore();

const playlist = ref<PlaylistDetail | null>(null);
const loading = ref(true);
const busy = ref(false);
const editing = ref(false);
const editTitle = ref("");
const editDescription = ref("");
const dragIndex = ref<number | null>(null);
const id = computed(() => route.params.id as string);

// --- Add pieces from within the playlist ---
const adding = ref(false);
const pieceQuery = ref("");
const existingIds = computed(() => new Set(playlist.value?.pieces.map((p) => p.id) ?? []));
const candidates = computed(() =>
  searchPieces(store.list, { query: pieceQuery.value, ensemble: "", tag: "" })
    .filter((p) => !existingIds.value.has(p.id))
    .slice(0, 25),
);

const msg = (e: unknown) => (e instanceof ApiError ? t(e.code) : t("errors.generic"));

async function load() {
  loading.value = true;
  try {
    playlist.value = await getPlaylist(id.value);
  } catch (e) {
    notify.error(msg(e));
  } finally {
    loading.value = false;
  }
}
onMounted(() => {
  load();
  if (!store.list.length) store.fetchList().catch(() => {});
});

async function addPiece(pieceId: string) {
  busy.value = true;
  try {
    playlist.value = await addPlaylistItem(id.value, pieceId);
  } catch (e) {
    notify.error(msg(e));
  } finally {
    busy.value = false;
  }
}

function startEdit() {
  editTitle.value = playlist.value?.title ?? "";
  editDescription.value = playlist.value?.description ?? "";
  editing.value = true;
}
async function saveEdit() {
  if (!editTitle.value.trim()) return;
  try {
    playlist.value = await updatePlaylist(id.value, {
      title: editTitle.value.trim(),
      description: editDescription.value.trim(),
    });
    editing.value = false;
  } catch (e) {
    notify.error(msg(e));
  }
}

/** Persist a new item order (array of itemIds) and refresh from the response. */
async function commitOrder(order: string[]) {
  busy.value = true;
  try {
    playlist.value = await reorderPlaylist(id.value, order);
  } catch (e) {
    notify.error(msg(e));
  } finally {
    busy.value = false;
  }
}

async function move(index: number, dir: -1 | 1) {
  if (!playlist.value) return;
  const to = index + dir;
  const order = playlist.value.pieces.map((p) => p.itemId);
  if (to < 0 || to >= order.length) return;
  [order[index], order[to]] = [order[to]!, order[index]!];
  await commitOrder(order);
}

async function onDrop(to: number) {
  const from = dragIndex.value;
  dragIndex.value = null;
  if (from === null || from === to || !playlist.value) return;
  const order = playlist.value.pieces.map((p) => p.itemId);
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved!);
  await commitOrder(order);
}

async function remove(itemId: string) {
  busy.value = true;
  try {
    playlist.value = await removePlaylistItem(id.value, itemId);
  } catch (e) {
    notify.error(msg(e));
  } finally {
    busy.value = false;
  }
}

async function onDelete() {
  if (!(await confirm({ title: t("playlist.deleteConfirm"), danger: true, confirmLabel: t("common.delete") }))) return;
  try {
    await deletePlaylist(id.value);
    notify.success(t("playlist.deleted"));
    router.push({ name: "playlists" });
  } catch (e) {
    notify.error(msg(e));
  }
}
</script>

<template>
  <div class="mx-auto max-w-2xl">
    <p v-if="loading" class="py-8 text-center text-stone-500">{{ t("common.loading") }}</p>

    <div v-else-if="playlist">
      <div class="mb-2 flex flex-wrap items-center gap-3">
        <template v-if="editing">
          <input v-model="editTitle" class="flex-1 rounded-md border border-stone-300 px-3 py-2 text-lg font-bold dark:border-stone-700 dark:bg-stone-800" @keyup.enter="saveEdit" />
          <IconButton :label="t('common.save')" @click="saveEdit"><Check class="size-4" /></IconButton>
        </template>
        <template v-else>
          <h1 class="flex-1 text-2xl font-bold">{{ playlist.title }}</h1>
          <IconButton :label="t('common.edit')" size="sm" @click="startEdit"><Pencil class="size-4" /></IconButton>
        </template>
        <ShareManager type="playlist" :id="id" />
        <BaseButton variant="danger" size="sm" @click="onDelete"><Trash2 class="size-4" /> {{ t("common.delete") }}</BaseButton>
      </div>

      <BaseButton :variant="adding ? 'primary' : 'secondary'" size="sm" class="mb-3" @click="adding = !adding">
        <Plus class="size-4" /> {{ t("playlist.addPieces") }}
      </BaseButton>

      <!-- Add-pieces picker: search the catalog, click to append -->
      <div v-if="adding" class="mb-4 rounded-xl border border-stone-200 p-3 dark:border-stone-800">
        <div class="relative mb-2">
          <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
          <input
            v-model="pieceQuery"
            type="search"
            :placeholder="t('playlist.searchPieces')"
            class="w-full rounded-md border border-stone-300 py-2 pl-9 pr-3 text-sm dark:border-stone-700 dark:bg-stone-800"
          />
        </div>
        <ul class="max-h-72 space-y-1 overflow-auto">
          <li v-for="p in candidates" :key="p.id">
            <button
              type="button"
              :disabled="busy"
              class="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-stone-100 disabled:opacity-50 dark:hover:bg-stone-800"
              @click="addPiece(p.id)"
            >
              <Plus class="size-4 shrink-0 text-stone-400" />
              <span class="min-w-0 flex-1">
                <span class="block truncate font-medium">{{ p.title }}</span>
                <span v-if="p.composer" class="block truncate text-xs text-stone-500">{{ p.composer }}</span>
              </span>
            </button>
          </li>
          <li v-if="candidates.length === 0" class="px-2 py-3 text-center text-sm text-stone-500">
            {{ pieceQuery ? t("playlist.noMatches") : t("playlist.allAdded") }}
          </li>
        </ul>
      </div>

      <textarea
        v-if="editing"
        v-model="editDescription"
        :placeholder="t('playlist.descriptionPlaceholder')"
        rows="2"
        class="mb-4 w-full rounded-md border border-stone-300 px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-800"
      />
      <p v-else-if="playlist.description" class="mb-4 whitespace-pre-line text-sm text-stone-600 dark:text-stone-300">{{ playlist.description }}</p>

      <p v-if="playlist.pieces.length === 0" class="py-8 text-center text-stone-500">{{ t("playlist.noPieces") }}</p>
      <template v-else>
        <p class="mb-2 text-xs text-stone-500">{{ t("playlist.dragHint") }}</p>
        <ul class="divide-y divide-stone-200 rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
          <li
            v-for="(p, i) in playlist.pieces"
            :key="p.itemId"
            draggable="true"
            class="flex items-center gap-2 px-3 py-2"
            :class="dragIndex === i ? 'opacity-50' : ''"
            @dragstart="dragIndex = i"
            @dragover.prevent
            @drop="onDrop(i)"
            @dragend="dragIndex = null"
          >
            <GripVertical class="size-4 shrink-0 cursor-grab text-stone-400" />
            <span class="w-6 text-center text-sm text-stone-500">{{ i + 1 }}</span>
            <div class="flex flex-col">
              <IconButton :label="t('piece.moveUp')" size="sm" class="size-6" :disabled="i === 0 || busy" @click="move(i, -1)"><ChevronUp class="size-4" /></IconButton>
              <IconButton :label="t('piece.moveDown')" size="sm" class="size-6" :disabled="i === playlist.pieces.length - 1 || busy" @click="move(i, 1)"><ChevronDown class="size-4" /></IconButton>
            </div>
            <RouterLink :to="{ name: 'piece', params: { id: p.id } }" class="min-w-0 flex-1">
              <span class="block truncate font-medium">{{ p.title }}</span>
              <span v-if="p.composer" class="block truncate text-sm text-stone-500">{{ p.composer }}</span>
            </RouterLink>
            <IconButton :label="t('playlist.removePiece')" variant="danger" size="sm" :disabled="busy" @click="remove(p.itemId)"><Trash2 class="size-4" /></IconButton>
          </li>
        </ul>
      </template>
    </div>

    <p v-else class="py-12 text-center text-stone-500">{{ t("errors.notFound") }}</p>
  </div>
</template>
