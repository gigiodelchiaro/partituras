<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from "vue";
import { useI18n } from "vue-i18n";
import { FileText, AudioLines, FileMusic, File as FileIcon, Eye, EyeOff, Download, X, Check, Wand2 } from "lucide-vue-next";
import type { Asset, Part } from "@/types";
import { assetUrl, updateAsset, deleteAsset, deriveNotation, formatBytes } from "@/api/assets";
import { ApiError } from "@/api/client";
import { useNotifications } from "@/stores/notifications";
import { confirm } from "@/composables/useConfirm";
import AudioPlayer from "./AudioPlayer.vue";
import IconButton from "./ui/IconButton.vue";

const NotationPlayer = defineAsyncComponent(() => import("./NotationPlayer.vue"));

const props = defineProps<{ asset: Asset; parts: Part[]; editable: boolean; url?: string }>();
const emit = defineEmits<{ (e: "changed"): void }>();
const { t } = useI18n();
const href = computed(() => props.url ?? assetUrl(props.asset.id));
const notify = useNotifications();

// Notation is the primary experience — open it inline by default (I4).
const open = ref(props.asset.kind === "musicxml");
const busy = ref(false);
const showNewPart = ref(false);
const newLabel = ref("");

const ICON = { pdf: FileText, audio: AudioLines, musicxml: FileMusic, other: FileIcon } as const;
const msg = (e: unknown) => (e instanceof ApiError ? t(e.code) : t("errors.generic"));

async function reassign(input: { partId?: string | null; newPartLabel?: string }) {
  busy.value = true;
  try {
    await updateAsset(props.asset.id, input);
    notify.success(t("asset.moved"));
    emit("changed");
  } catch (e) {
    notify.error(msg(e));
  } finally {
    busy.value = false;
  }
}

function onPartChange(e: Event) {
  const v = (e.target as HTMLSelectElement).value;
  if (v === "__new__") {
    showNewPart.value = true;
    return;
  }
  showNewPart.value = false;
  reassign({ partId: v || null });
}

function confirmNewPart() {
  if (!newLabel.value.trim()) return;
  reassign({ newPartLabel: newLabel.value.trim() });
  newLabel.value = "";
  showNewPart.value = false;
}

async function generate() {
  busy.value = true;
  try {
    await deriveNotation(props.asset.id);
    notify.success(t("notation.generated"));
    emit("changed");
  } catch (e) {
    notify.error(msg(e));
  } finally {
    busy.value = false;
  }
}

async function onDelete() {
  if (!(await confirm({ title: t("asset.deleteConfirm"), danger: true, confirmLabel: t("common.delete") }))) return;
  busy.value = true;
  try {
    await deleteAsset(props.asset.id);
    notify.success(t("asset.deleted"));
    emit("changed");
  } catch (e) {
    notify.error(msg(e));
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="rounded-lg border border-stone-200 px-3 py-2 dark:border-stone-800">
    <div class="flex items-center gap-2">
      <component :is="ICON[asset.kind]" class="size-4 shrink-0 text-stone-400" />
      <span class="min-w-0 flex-1 truncate text-sm font-medium" :title="asset.filename">{{ asset.filename }}</span>
      <span v-if="asset.derivedFromAssetId" class="shrink-0 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-stone-500 dark:bg-stone-800" :title="t('asset.derivedHint')">
        {{ t("asset.derived") }}
      </span>
      <span class="shrink-0 text-xs text-stone-500">{{ formatBytes(asset.sizeBytes) }}</span>

      <!-- Part assignment (a MusicXML full score is always global, so no picker) -->
      <select
        v-if="editable && !showNewPart && asset.kind !== 'musicxml'"
        :value="asset.partId ?? ''"
        :disabled="busy"
        class="max-w-36 shrink-0 rounded-md border border-stone-300 px-2 py-1 text-xs dark:border-stone-700 dark:bg-stone-800"
        @change="onPartChange"
      >
        <option value="">{{ t("asset.unassigned") }}</option>
        <option v-for="p in parts" :key="p.id" :value="p.id">{{ p.label }}</option>
        <option value="__new__">{{ t("asset.newPart") }}</option>
      </select>

      <!-- Engrave PDFs from MusicXML -->
      <IconButton v-if="editable && asset.kind === 'musicxml'" :label="t('notation.generate')" size="sm" :loading="busy" @click="generate">
        <Wand2 class="size-4" />
      </IconButton>

      <!-- musicxml: inline SVG notation toggle -->
      <IconButton v-if="asset.kind === 'musicxml'" :label="open ? t('notation.hide') : t('notation.show')" size="sm" @click="open = !open">
        <EyeOff v-if="open" class="size-4" /><Eye v-else class="size-4" />
      </IconButton>
      <!-- pdf: open in a new tab — the browser's native viewer keeps thin staff
           lines crisp, which the rasterizing inline pdf.js embed dropped. -->
      <a v-else-if="asset.kind === 'pdf'" :href="href" target="_blank" rel="noopener" :title="t('notation.show')"
        class="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800">
        <Eye class="size-4" />
      </a>
      <a v-else-if="asset.kind === 'other'" :href="href" download :title="asset.filename"
        class="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800">
        <Download class="size-4" />
      </a>

      <IconButton v-if="editable" :label="t('common.delete')" variant="danger" size="sm" :loading="busy" @click="onDelete">
        <X class="size-4" />
      </IconButton>
    </div>

    <!-- New-part inline input -->
    <div v-if="showNewPart" class="mt-2 flex gap-2">
      <input
        v-model="newLabel"
        :placeholder="t('asset.newPartPlaceholder')"
        class="min-w-0 flex-1 rounded-md border border-stone-300 px-2 py-1 text-xs dark:border-stone-700 dark:bg-stone-800"
        @keyup.enter="confirmNewPart"
      />
      <IconButton :label="t('common.save')" size="sm" :disabled="!newLabel.trim()" @click="confirmNewPart"><Check class="size-4" /></IconButton>
      <IconButton :label="t('common.cancel')" size="sm" @click="showNewPart = false"><X class="size-4" /></IconButton>
    </div>

    <!-- Audio always inline; notation behind the toggle (PDFs open in a new tab) -->
    <AudioPlayer v-if="asset.kind === 'audio'" :asset="asset" :url="href" class="mt-2" />
    <div v-else-if="open && asset.kind === 'musicxml'" class="mt-2">
      <NotationPlayer :url="href" />
    </div>
  </div>
</template>
