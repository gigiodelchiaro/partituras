<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useRoute, useRouter, onBeforeRouteLeave } from "vue-router";
import { useI18n } from "vue-i18n";
import { confirm } from "@/composables/useConfirm";
import { Plus, Trash2, ChevronUp, ChevronDown, Youtube, Loader2, X } from "lucide-vue-next";
import { usePiecesStore } from "@/stores/pieces";
import { api, ApiError } from "@/api/client";
import { useNotifications } from "@/stores/notifications";
import { fetchYoutubeMeta, fetchSuggestions } from "@/api/meta";
import { uploadAsset, deriveNotation, kindForFile, formatBytes } from "@/api/assets";
import type { EnsembleType, PieceInput, YoutubeMeta, Suggestions } from "@/types";
import BaseButton from "@/components/ui/BaseButton.vue";
import IconButton from "@/components/ui/IconButton.vue";
import UploadButton from "@/components/UploadButton.vue";
import DropZone from "@/components/ui/DropZone.vue";
import TagInput from "@/components/ui/TagInput.vue";
import BiblicalReferenceInput from "@/components/ui/BiblicalReferenceInput.vue";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const store = usePiecesStore();
const notify = useNotifications();

const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => !!id.value);

const form = ref({
  title: "",
  composer: "",
  arranger: "",
  lyricist: "",
  language: "",
  ensembleType: "choir" as EnsembleType,
  description: "",
  altTitles: "",
  lyrics: "",
  biblicalReference: "",
  youtubeUrl: "",
});
const tags = ref<string[]>([]);
/** Editable part list; `id` present = existing part (for reconcile on save). */
const partList = ref<{ id?: string; label: string }[]>([]);
/** Snapshot of parts as loaded, to diff against on save. */
const originalParts = ref<{ id: string; label: string }[]>([]);

/** Files chosen on the create form, uploaded after the piece exists. */
const stagedFiles = ref<File[]>([]);
const stageFile = (file: File) => stagedFiles.value.push(file);
const unstage = (i: number) => stagedFiles.value.splice(i, 1);

const error = ref("");
const saving = ref(false);
const suggestions = ref<Suggestions>({ composers: [], arrangers: [] });

// Guard against losing edits: mark dirty on any change after the initial load.
const dirty = ref(false);
let ready = false;
watch([form, tags, partList, stagedFiles], () => { if (ready) dirty.value = true; }, { deep: true });
onBeforeRouteLeave(async () => {
  if (!dirty.value) return true;
  return confirm({ title: t("piece.unsavedTitle"), message: t("piece.unsavedBody"), confirmLabel: t("piece.leaveAnyway"), danger: true });
});

const ytMeta = ref<YoutubeMeta | null>(null);
const ytLoading = ref(false);

const fieldClass =
  "w-full rounded-md border border-stone-300 px-3 py-2 text-sm focus:border-brand-500 dark:border-stone-700 dark:bg-stone-800";

function applyPreset() {
  const preset = store.ensembles.find((e) => e.type === form.value.ensembleType);
  partList.value = (preset?.defaultParts ?? []).map((label) => ({ label }));
}

onMounted(async () => {
  await Promise.all([
    store.fetchEnsembles(),
    store.fetchLanguages(),
    store.fetchBibleBooks().catch(() => {}),
    store.fetchTags().catch(() => {}),
    fetchSuggestions()
      .then((s) => (suggestions.value = s))
      .catch(() => {}),
  ]);
  if (isEdit.value && id.value) {
    const piece = await store.get(id.value);
    form.value = {
      title: piece.title,
      composer: piece.composer ?? "",
      arranger: piece.arranger ?? "",
      lyricist: piece.lyricist ?? "",
      language: piece.language ?? "",
      ensembleType: piece.ensembleType,
      description: piece.description ?? "",
      altTitles: piece.altTitles ?? "",
      lyrics: piece.lyrics ?? "",
      biblicalReference: piece.biblicalReference ?? "",
      youtubeUrl: piece.youtubeUrl ?? "",
    };
    tags.value = [...piece.tags];
    partList.value = piece.parts.map((p) => ({ id: p.id, label: p.label }));
    originalParts.value = piece.parts.map((p) => ({ id: p.id, label: p.label }));
  } else {
    applyPreset();
  }
  await nextTick();
  ready = true;
});

function onEnsembleChange() {
  if (!isEdit.value) applyPreset();
}

// --- YouTube metadata lookup (debounced) ---
let ytTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => form.value.youtubeUrl,
  (url) => {
    clearTimeout(ytTimer);
    ytMeta.value = null;
    const trimmed = url.trim();
    if (!trimmed) return;
    ytTimer = setTimeout(async () => {
      ytLoading.value = true;
      try {
        const meta = await fetchYoutubeMeta(trimmed);
        if (meta.title || meta.thumbnail) {
          ytMeta.value = meta;
          if (!form.value.title.trim() && meta.title) form.value.title = meta.title; // fill only when empty
        }
      } catch {
        /* not a YouTube URL, or lookup unavailable */
      } finally {
        ytLoading.value = false;
      }
    }, 600);
  },
);

function useYtTitle() {
  if (ytMeta.value?.title) form.value.title = ytMeta.value.title;
}

// --- Parts editor ---
function addPart() {
  partList.value.push({ label: "" });
}
function removePart(index: number) {
  partList.value.splice(index, 1);
}
function movePart(index: number, dir: -1 | 1) {
  const to = index + dir;
  if (to < 0 || to >= partList.value.length) return;
  const items = partList.value;
  [items[index], items[to]] = [items[to]!, items[index]!];
}

/** Reconcile edited parts against the loaded snapshot via the part endpoints. */
async function reconcileParts(pieceId: string) {
  const edited = partList.value.filter((p) => p.label.trim());
  const keptIds = new Set(edited.filter((p) => p.id).map((p) => p.id));

  for (const orig of originalParts.value) {
    if (!keptIds.has(orig.id)) await api.del(`/parts/${orig.id}`);
  }
  for (let i = 0; i < edited.length; i++) {
    const p = edited[i]!;
    if (!p.id) {
      await api.post(`/pieces/${pieceId}/parts`, { label: p.label.trim(), sortOrder: i });
    } else {
      const orig = originalParts.value.find((o) => o.id === p.id);
      const origIndex = originalParts.value.findIndex((o) => o.id === p.id);
      if (!orig || orig.label !== p.label.trim() || origIndex !== i) {
        await api.patch(`/parts/${p.id}`, { label: p.label.trim(), sortOrder: i });
      }
    }
  }
}

async function submit() {
  error.value = "";
  saving.value = true;
  try {
    const base: PieceInput = {
      title: form.value.title,
      composer: form.value.composer || undefined,
      arranger: form.value.arranger || undefined,
      lyricist: form.value.lyricist || undefined,
      language: form.value.language || undefined,
      ensembleType: form.value.ensembleType,
      description: form.value.description || undefined,
      altTitles: form.value.altTitles || undefined,
      lyrics: form.value.lyrics || undefined,
      biblicalReference: form.value.biblicalReference || undefined,
      youtubeUrl: form.value.youtubeUrl || undefined,
      tags: tags.value,
    };

    if (isEdit.value && id.value) {
      await store.update(id.value, base);
      await reconcileParts(id.value);
      dirty.value = false;
      notify.success(t("piece.saved"));
      router.push({ name: "piece", params: { id: id.value } });
    } else {
      const created = await store.create({
        ...base,
        parts: partList.value.filter((p) => p.label.trim()).map((p, i) => ({ label: p.label.trim(), sortOrder: i })),
      });
      // Upload any staged files now that the piece exists (best-effort, in order).
      for (const file of stagedFiles.value) {
        try {
          const kind = kindForFile(file.name);
          const asset = await uploadAsset(created.id, { kind, file });
          if (kind === "musicxml") await deriveNotation(asset.id).catch(() => {});
        } catch {
          /* a failed file shouldn't lose the created piece */
        }
      }
      dirty.value = false;
      notify.success(t("piece.saved"));
      router.push({ name: "piece", params: { id: created.id } });
    }
  } catch (e) {
    error.value = e instanceof ApiError ? t(e.code) : t("errors.generic");
    notify.error(error.value);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="mx-auto max-w-2xl">
    <h1 class="mb-5 text-xl font-bold">{{ isEdit ? t("piece.editTitle") : t("piece.createTitle") }}</h1>

    <form class="space-y-4" @submit.prevent="submit">
      <!-- YouTube link first: it can pre-fill the title -->
      <label class="block">
        <span class="mb-1 block text-sm font-medium">{{ t("piece.youtubeUrl") }}</span>
        <div class="relative">
          <Youtube class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
          <input v-model="form.youtubeUrl" type="url" placeholder="https://youtube.com/watch?v=…" :class="[fieldClass, 'pl-9']" />
          <Loader2 v-if="ytLoading" class="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-stone-400" />
        </div>
      </label>

      <!-- Metadata pulled from the link -->
      <div
        v-if="ytMeta"
        class="flex items-center gap-3 rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-stone-800/40"
      >
        <img v-if="ytMeta.thumbnail" :src="ytMeta.thumbnail" alt="" class="h-12 w-20 shrink-0 rounded object-cover" />
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium">{{ ytMeta.title }}</p>
          <p v-if="ytMeta.author" class="truncate text-xs text-stone-500">{{ t("piece.youtubeChannel") }}: {{ ytMeta.author }}</p>
        </div>
        <BaseButton v-if="ytMeta.title && ytMeta.title !== form.title" variant="secondary" size="sm" @click="useYtTitle">
          {{ t("piece.useTitle") }}
        </BaseButton>
      </div>

      <label class="block">
        <span class="mb-1 block text-sm font-medium">{{ t("piece.title") }} <span class="text-red-500" aria-hidden="true">*</span></span>
        <input v-model="form.title" required :class="fieldClass" />
      </label>

      <label class="block">
        <span class="mb-1 block text-sm font-medium">{{ t("piece.altTitles") }}</span>
        <textarea v-model="form.altTitles" rows="2" :placeholder="t('piece.altTitlesPlaceholder')" :class="fieldClass"></textarea>
        <span class="mt-1 block text-xs text-stone-400">{{ t("piece.altTitlesHint") }}</span>
      </label>

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label class="block">
          <span class="mb-1 block text-sm font-medium">{{ t("piece.composer") }}</span>
          <input v-model="form.composer" list="composer-list" :class="fieldClass" />
          <datalist id="composer-list">
            <option v-for="c in suggestions.composers" :key="c" :value="c" />
          </datalist>
        </label>
        <label class="block">
          <span class="mb-1 block text-sm font-medium">{{ t("piece.arranger") }}</span>
          <input v-model="form.arranger" list="arranger-list" :class="fieldClass" />
          <datalist id="arranger-list">
            <option v-for="a in suggestions.arrangers" :key="a" :value="a" />
          </datalist>
        </label>
        <label class="block">
          <span class="mb-1 block text-sm font-medium">{{ t("piece.lyricist") }}</span>
          <input v-model="form.lyricist" :class="fieldClass" />
        </label>
        <label class="block">
          <span class="mb-1 block text-sm font-medium">{{ t("piece.language") }}</span>
          <select v-model="form.language" :class="fieldClass">
            <option value="">{{ t("piece.languageNone") }}</option>
            <option v-for="l in store.languages" :key="l.code" :value="l.code">{{ t(l.labelKey) }}</option>
          </select>
        </label>
      </div>

      <div>
        <span class="mb-1 block text-sm font-medium">{{ t("piece.biblicalReference") }}</span>
        <BiblicalReferenceInput v-model="form.biblicalReference" :books="store.bibleBooks" />
      </div>

      <label class="block">
        <span class="mb-1 block text-sm font-medium">{{ t("piece.tags") }}</span>
        <TagInput v-model="tags" :suggestions="store.tags" :placeholder="t('piece.tagsPlaceholder')" />
      </label>

      <label class="block">
        <span class="mb-1 block text-sm font-medium">{{ t("piece.description") }}</span>
        <textarea v-model="form.description" rows="3" :class="fieldClass"></textarea>
      </label>

      <label class="block">
        <span class="mb-1 block text-sm font-medium">{{ t("piece.lyrics") }}</span>
        <textarea v-model="form.lyrics" rows="6" :placeholder="t('piece.lyricsPlaceholder')" :class="[fieldClass, 'font-serif leading-relaxed']"></textarea>
      </label>

      <!-- Files: stage on create, uploaded after the piece is saved -->
      <div v-if="!isEdit" class="rounded-lg border border-stone-200 p-3 dark:border-stone-800">
        <div class="mb-1 flex items-center gap-2">
          <span class="text-sm font-medium">{{ t("piece.files") }}</span>
          <UploadButton class="ml-auto" :label="t('asset.upload')" accept=".pdf,audio/*,.xml,.musicxml,.mxl" @select="stageFile" />
        </div>
        <p class="mb-2 text-xs text-stone-400">{{ t("piece.filesHint") }}</p>
        <DropZone @files="(files) => files.forEach(stageFile)">
          <ul v-if="stagedFiles.length" class="space-y-1">
            <li v-for="(f, i) in stagedFiles" :key="i" class="flex items-center gap-2 text-sm">
              <span class="min-w-0 flex-1 truncate">{{ f.name }}</span>
              <span class="shrink-0 text-xs text-stone-500">{{ formatBytes(f.size) }}</span>
              <IconButton :label="t('common.delete')" variant="danger" size="sm" @click="unstage(i)"><X class="size-4" /></IconButton>
            </li>
          </ul>
          <p v-else class="py-3 text-center text-xs text-stone-400">{{ t("asset.dropHint") }}</p>
        </DropZone>
      </div>

      <!-- Formation drives the suggested parts, so the two sit together. -->
      <label class="block">
        <span class="mb-1 block text-sm font-medium">{{ t("piece.ensemble") }}</span>
        <select v-model="form.ensembleType" :disabled="isEdit" :class="[fieldClass, 'disabled:opacity-60']" @change="onEnsembleChange">
          <option v-for="e in store.ensembles" :key="e.type" :value="e.type">{{ t(e.labelKey) }}</option>
        </select>
        <span v-if="!isEdit" class="mt-1 block text-xs text-stone-400">{{ t("piece.ensembleHint") }}</span>
      </label>

      <!-- Parts: now optional (auto-created from files/MusicXML); collapsed on create -->
      <details :open="isEdit" class="rounded-lg border border-stone-200 p-3 dark:border-stone-800">
        <summary class="cursor-pointer text-sm font-medium">{{ t("piece.partsAdvanced") }}</summary>
        <p class="mb-2 mt-2 text-xs text-stone-400">{{ t("piece.partsHint") }}</p>
        <div class="space-y-2">
          <div v-for="(part, i) in partList" :key="i" class="flex items-center gap-1">
            <div class="flex flex-col">
              <IconButton :label="t('piece.moveUp')" size="sm" :disabled="i === 0" class="size-6" @click="movePart(i, -1)">
                <ChevronUp class="size-4" />
              </IconButton>
              <IconButton :label="t('piece.moveDown')" size="sm" :disabled="i === partList.length - 1" class="size-6" @click="movePart(i, 1)">
                <ChevronDown class="size-4" />
              </IconButton>
            </div>
            <input v-model="part.label" :placeholder="t('piece.partLabel')" :class="[fieldClass, 'flex-1']" />
            <IconButton :label="t('common.delete')" variant="danger" size="sm" @click="removePart(i)">
              <Trash2 class="size-4" />
            </IconButton>
          </div>
          <p v-if="partList.length === 0" class="text-sm text-stone-400">{{ t("piece.noParts") }}</p>
        </div>
        <BaseButton variant="ghost" size="sm" class="mt-2" @click="addPart">
          <Plus class="size-4" /> {{ t("piece.addPart") }}
        </BaseButton>
      </details>

      <p v-if="error" class="text-sm text-red-600">{{ error }}</p>

      <div class="flex gap-2">
        <BaseButton type="submit" :loading="saving">{{ t("common.save") }}</BaseButton>
        <BaseButton variant="secondary" :to="{ name: 'library' }">{{ t("common.cancel") }}</BaseButton>
      </div>
    </form>
  </div>
</template>
