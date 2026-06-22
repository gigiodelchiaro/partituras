<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { usePiecesStore } from "@/stores/pieces";
import { api, ApiError } from "@/api/client";
import type { EnsembleType, PieceInput } from "@/types";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const store = usePiecesStore();

const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => !!id.value);

const form = ref({
  title: "",
  composer: "",
  arranger: "",
  language: "",
  ensembleType: "choir" as EnsembleType,
  description: "",
  youtubeUrl: "",
});
const tagsInput = ref("");
/** Editable part list; `id` present = existing part (for reconcile on save). */
const partList = ref<{ id?: string; label: string }[]>([]);
/** Snapshot of parts as loaded, to diff against on save. */
const originalParts = ref<{ id: string; label: string }[]>([]);

const error = ref("");
const saving = ref(false);

function applyPreset() {
  const preset = store.ensembles.find((e) => e.type === form.value.ensembleType);
  partList.value = (preset?.defaultParts ?? []).map((label) => ({ label }));
}

onMounted(async () => {
  await store.fetchEnsembles();
  if (isEdit.value && id.value) {
    const piece = await store.get(id.value);
    form.value = {
      title: piece.title,
      composer: piece.composer ?? "",
      arranger: piece.arranger ?? "",
      language: piece.language ?? "",
      ensembleType: piece.ensembleType,
      description: piece.description ?? "",
      youtubeUrl: piece.youtubeUrl ?? "",
    };
    tagsInput.value = piece.tags.join(", ");
    partList.value = piece.parts.map((p) => ({ id: p.id, label: p.label }));
    originalParts.value = piece.parts.map((p) => ({ id: p.id, label: p.label }));
  } else {
    applyPreset();
  }
});

function onEnsembleChange() {
  if (!isEdit.value) applyPreset();
}

function addPart() {
  partList.value.push({ label: "" });
}
function removePart(index: number) {
  partList.value.splice(index, 1);
}

function parseTags(): string[] {
  return tagsInput.value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Reconcile edited parts against the loaded snapshot via the part endpoints. */
async function reconcileParts(pieceId: string) {
  const edited = partList.value.filter((p) => p.label.trim());
  const keptIds = new Set(edited.filter((p) => p.id).map((p) => p.id));

  // Deletions
  for (const orig of originalParts.value) {
    if (!keptIds.has(orig.id)) await api.del(`/parts/${orig.id}`);
  }
  // Creations + renames/reorders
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
      language: form.value.language || undefined,
      ensembleType: form.value.ensembleType,
      description: form.value.description || undefined,
      youtubeUrl: form.value.youtubeUrl || undefined,
      tags: parseTags(),
    };

    if (isEdit.value && id.value) {
      await store.update(id.value, base);
      await reconcileParts(id.value);
      router.push({ name: "piece", params: { id: id.value } });
    } else {
      const created = await store.create({
        ...base,
        parts: partList.value.filter((p) => p.label.trim()).map((p, i) => ({ label: p.label.trim(), sortOrder: i })),
      });
      router.push({ name: "piece", params: { id: created.id } });
    }
  } catch (e) {
    error.value = e instanceof ApiError ? t(e.code) : t("errors.generic");
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="mx-auto max-w-2xl">
    <h1 class="mb-5 text-xl font-bold">{{ isEdit ? t("piece.editTitle") : t("piece.createTitle") }}</h1>

    <form class="space-y-4" @submit.prevent="submit">
      <label class="block text-sm">
        <span class="mb-1 block font-medium">{{ t("piece.title") }}</span>
        <input v-model="form.title" required class="w-full rounded-md border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
      </label>

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label class="block text-sm">
          <span class="mb-1 block font-medium">{{ t("piece.composer") }}</span>
          <input v-model="form.composer" class="w-full rounded-md border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
        </label>
        <label class="block text-sm">
          <span class="mb-1 block font-medium">{{ t("piece.arranger") }}</span>
          <input v-model="form.arranger" class="w-full rounded-md border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
        </label>
        <label class="block text-sm">
          <span class="mb-1 block font-medium">{{ t("piece.language") }}</span>
          <input v-model="form.language" class="w-full rounded-md border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
        </label>
        <label class="block text-sm">
          <span class="mb-1 block font-medium">{{ t("piece.ensemble") }}</span>
          <select
            v-model="form.ensembleType"
            :disabled="isEdit"
            class="w-full rounded-md border border-slate-300 px-3 py-2 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
            @change="onEnsembleChange"
          >
            <option v-for="e in store.ensembles" :key="e.type" :value="e.type">{{ t(e.labelKey) }}</option>
          </select>
        </label>
      </div>

      <label class="block text-sm">
        <span class="mb-1 block font-medium">{{ t("piece.youtubeUrl") }}</span>
        <input v-model="form.youtubeUrl" type="url" placeholder="https://youtube.com/watch?v=…" class="w-full rounded-md border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
      </label>

      <label class="block text-sm">
        <span class="mb-1 block font-medium">{{ t("piece.tags") }} <span class="text-slate-400">({{ t("common.optional") }})</span></span>
        <input v-model="tagsInput" placeholder="sacra, natal, a cappella" class="w-full rounded-md border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
      </label>

      <label class="block text-sm">
        <span class="mb-1 block font-medium">{{ t("piece.description") }}</span>
        <textarea v-model="form.description" rows="3" class="w-full rounded-md border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"></textarea>
      </label>

      <fieldset class="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
        <legend class="px-1 text-sm font-medium">{{ t("piece.parts") }}</legend>
        <div class="space-y-2">
          <div v-for="(part, i) in partList" :key="i" class="flex items-center gap-2">
            <input
              v-model="part.label"
              :placeholder="t('piece.partLabel')"
              class="flex-1 rounded-md border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <button type="button" class="rounded px-2 py-1 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950" @click="removePart(i)">
              ✕
            </button>
          </div>
          <p v-if="partList.length === 0" class="text-sm text-slate-400">{{ t("piece.noParts") }}</p>
        </div>
        <button type="button" class="mt-2 text-sm text-indigo-600 hover:underline" @click="addPart">+ {{ t("piece.addPart") }}</button>
      </fieldset>

      <p v-if="error" class="text-sm text-red-600">{{ error }}</p>

      <div class="flex gap-2">
        <button type="submit" :disabled="saving" class="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
          {{ saving ? t("common.loading") : t("common.save") }}
        </button>
        <RouterLink :to="{ name: 'library' }" class="rounded-md border border-slate-300 px-4 py-2 dark:border-slate-700">{{ t("common.cancel") }}</RouterLink>
      </div>
    </form>
  </div>
</template>
