<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { Pencil, Trash2, BookOpen, FileText, AudioLines, FileMusic, File as FileIcon, Download } from "lucide-vue-next";
import { zipSync } from "fflate";
import { usePiecesStore } from "@/stores/pieces";
import { uploadAsset, deriveNotation, kindForFile, assetUrl } from "@/api/assets";
import { ApiError } from "@/api/client";
import { useNotifications } from "@/stores/notifications";
import { confirm } from "@/composables/useConfirm";
import type { PieceDetail, Asset } from "@/types";
import AssetRow from "@/components/AssetRow.vue";
import YouTubeEmbed from "@/components/YouTubeEmbed.vue";
import UploadButton from "@/components/UploadButton.vue";
import ShareManager from "@/components/ShareManager.vue";
import AddToPlaylist from "@/components/AddToPlaylist.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import DropZone from "@/components/ui/DropZone.vue";
import SkeletonBlock from "@/components/ui/SkeletonBlock.vue";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const store = usePiecesStore();
const notify = useNotifications();

const piece = ref<PieceDetail | null>(null);
const loading = ref(true);
const busy = ref(false);
const id = computed(() => route.params.id as string);

const msg = (e: unknown) => (e instanceof ApiError ? t(e.code) : t("errors.generic"));

async function load() {
  loading.value = true;
  try {
    piece.value = await store.get(id.value);
  } catch (e) {
    notify.error(msg(e));
  } finally {
    loading.value = false;
  }
}
onMounted(load);

// Resources at a glance: count files per type (skip empties in the bar).
const RESOURCE_ICONS = { pdf: FileText, audio: AudioLines, musicxml: FileMusic, other: FileIcon } as const;
const resourceCounts = computed(() => {
  const a = piece.value?.assets ?? [];
  return (["pdf", "audio", "musicxml", "other"] as const)
    .map((kind) => ({ kind, icon: RESOURCE_ICONS[kind], count: a.filter((x) => x.kind === kind).length }))
    .filter((r) => r.count > 0);
});

// Alternative titles (stored one per line) shown under the heading.
const altTitles = computed(() => (piece.value?.altTitles ?? "").split("\n").map((s) => s.trim()).filter(Boolean));
const partLabel = (p: { label: string; canonical?: string }) => p.canonical || p.label;

// Sort within a group by file type — MusicXML (the interactive notation) leads,
// then the printable/listenable fallbacks.
const KIND_RANK: Record<Asset["kind"], number> = { musicxml: 0, pdf: 1, audio: 2, other: 3 };
const byKind = (assets: Asset[]) => [...assets].sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind]);

// A MusicXML full score covers every voice, so it's always global (never tied to
// one part) — its interactive player has its own per-voice focus.
const isGlobal = (a: Asset) => !a.partId || a.kind === "musicxml";
const inPart = (a: Asset, partId: string) => a.kind !== "musicxml" && a.partId === partId;

// Filter the file list to one part. Only parts that actually have (part-specific)
// files are worth offering; empty parts stay out of the way.
const partFilter = ref("");
const partsWithFiles = computed(() =>
  (piece.value?.parts ?? []).filter((p) => piece.value!.assets.some((a) => inPart(a, p.id))),
);

// Two-level layout: by part first, by file type within. The global files (full
// score / unassigned) always show — a part filter only narrows the part groups.
const unassigned = computed(() => byKind(piece.value?.assets.filter(isGlobal) ?? []));
const partGroups = computed(() =>
  partsWithFiles.value
    .filter((p) => !partFilter.value || p.id === partFilter.value)
    .map((part) => ({ part, assets: byKind(piece.value!.assets.filter((a) => inPart(a, part.id))) })),
);

const uploadPct = ref<number | null>(null);

async function onUpload(file: File) {
  busy.value = true;
  uploadPct.value = 0;
  try {
    const kind = kindForFile(file.name);
    const asset = await uploadAsset(id.value, { kind, file }, (p) => (uploadPct.value = p));
    notify.success(t("asset.uploaded"));
    // A MusicXML upload auto-engraves the full score + per-voice PDFs.
    if (kind === "musicxml") {
      try {
        await deriveNotation(asset.id);
        notify.success(t("notation.generated"));
      } catch (e) {
        notify.error(msg(e));
      }
    }
    await load();
  } catch (e) {
    notify.error(msg(e));
  } finally {
    busy.value = false;
    uploadPct.value = null;
  }
}

async function onDropFiles(files: File[]) {
  for (const f of files) await onUpload(f);
}

const pdfAssets = computed(() => piece.value?.assets.filter((a) => a.kind === "pdf") ?? []);

/** Zip every PDF (full score + parts) client-side and download it. */
async function downloadAllPdfs() {
  if (!piece.value) return;
  const entries: Record<string, Uint8Array> = {};
  for (const a of pdfAssets.value) {
    let name = a.filename;
    for (let i = 2; entries[name]; i++) name = a.filename.replace(/(\.pdf)?$/i, ` (${i})$1`);
    entries[name] = new Uint8Array(await (await fetch(assetUrl(a.id))).arrayBuffer());
  }
  const blob = new Blob([zipSync(entries)], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${piece.value.title}.zip`;
  link.click();
  URL.revokeObjectURL(url);
}

async function onDeletePiece() {
  if (!(await confirm({ title: t("piece.deleteConfirm"), danger: true, confirmLabel: t("common.delete") }))) return;
  try {
    await store.remove(id.value);
    notify.success(t("piece.deleted"));
    router.push({ name: "library" });
  } catch (e) {
    notify.error(msg(e));
  }
}
</script>

<template>
  <!-- Loading skeleton -->
  <div v-if="loading" class="space-y-6">
    <div class="space-y-2">
      <SkeletonBlock width="50%" height="1.75rem" />
      <SkeletonBlock width="30%" height="1rem" />
    </div>
    <SkeletonBlock height="9rem" rounded="rounded-xl" />
  </div>

  <div v-else-if="piece">
    <!-- Header -->
    <div class="mb-6 flex flex-wrap items-start gap-3">
      <div>
        <h1 class="text-2xl font-bold">{{ piece.title }}</h1>
        <p class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-stone-500">
          <span v-if="piece.composer">{{ piece.composer }}</span>
          <span v-if="piece.lyricist"> · {{ t("piece.lyricist") }}: {{ piece.lyricist }}</span>
          <span v-if="piece.arranger"> · {{ t("piece.arranger") }}: {{ piece.arranger }}</span>
          <span class="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 dark:bg-brand-950 dark:text-brand-300">
            {{ t(`ensemble.${piece.ensembleType}`) }}
          </span>
        </p>
        <p v-if="altTitles.length" class="mt-1 text-sm text-stone-400">{{ t("piece.alsoKnownAs") }}: {{ altTitles.join(" · ") }}</p>
        <p v-if="piece.biblicalReference" class="mt-1 flex items-center gap-1.5 text-sm text-stone-500">
          <BookOpen class="size-4 shrink-0" /> {{ piece.biblicalReference }}
        </p>
        <div v-if="piece.tags.length" class="mt-2 flex flex-wrap gap-1">
          <span v-for="tag in piece.tags" :key="tag" class="rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-600 dark:bg-stone-800 dark:text-stone-300">{{ tag }}</span>
        </div>
      </div>
      <div class="ml-auto flex items-center gap-2">
        <AddToPlaylist :piece-id="id" />
        <ShareManager type="piece" :id="id" />
        <BaseButton variant="secondary" size="sm" :to="{ name: 'piece-edit', params: { id } }">
          <Pencil class="size-4" /> {{ t("common.edit") }}
        </BaseButton>
        <BaseButton variant="danger" size="sm" @click="onDeletePiece">
          <Trash2 class="size-4" /> {{ t("common.delete") }}
        </BaseButton>
      </div>
    </div>

    <p v-if="piece.description" class="mb-6 whitespace-pre-line text-sm text-stone-600 dark:text-stone-300">{{ piece.description }}</p>

    <!-- Lyrics -->
    <section v-if="piece.lyrics" class="mb-8">
      <h2 class="mb-2 text-lg font-semibold">{{ t("piece.lyrics") }}</h2>
      <p class="whitespace-pre-line font-serif leading-relaxed text-stone-700 dark:text-stone-200">{{ piece.lyrics }}</p>
    </section>

    <!-- Files -->
    <section class="mb-8">
      <div class="mb-3 flex flex-wrap items-center gap-3">
        <h2 class="text-lg font-semibold">{{ t("asset.resources") }}</h2>
        <!-- Resources at a glance -->
        <div class="flex items-center gap-3 text-sm text-stone-500">
          <span v-for="r in resourceCounts" :key="r.kind" class="inline-flex items-center gap-1" :title="t(`asset.kind.${r.kind}`)">
            <component :is="r.icon" class="size-4" /> {{ r.count }}
          </span>
        </div>
        <div class="ml-auto flex items-center gap-2">
          <BaseButton v-if="pdfAssets.length > 1" variant="secondary" size="sm" @click="downloadAllPdfs">
            <Download class="size-4" /> {{ t("asset.downloadAll") }}
          </BaseButton>
          <UploadButton :label="t('asset.upload')" :title="t('asset.uploadHint')" accept=".pdf,audio/*,.xml,.musicxml,.mxl" :busy="busy" @select="onUpload" />
        </div>
      </div>

      <div v-if="uploadPct !== null" class="mb-3 h-1.5 overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
        <div class="h-full bg-brand-500 transition-[width]" :style="{ width: uploadPct + '%' }" />
      </div>

      <!-- Filter to one part (global files stay visible) — chips, one click each -->
      <div v-if="partsWithFiles.length" class="mb-3 flex flex-wrap gap-1.5">
        <button
          type="button"
          class="rounded-full px-3 py-1 text-xs font-medium transition"
          :class="partFilter === '' ? 'bg-brand-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700'"
          @click="partFilter = ''"
        >
          {{ t("asset.allParts") }}
        </button>
        <button
          v-for="p in partsWithFiles"
          :key="p.id"
          type="button"
          class="rounded-full px-3 py-1 text-xs font-medium transition"
          :class="partFilter === p.id ? 'bg-brand-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700'"
          @click="partFilter = p.id"
        >
          {{ partLabel(p) }}
        </button>
      </div>

      <DropZone @files="onDropFiles">
        <p v-if="piece.assets.length === 0" class="rounded-xl border border-dashed border-stone-300 py-8 text-center text-sm text-stone-500 dark:border-stone-700">
          {{ t("asset.dropHint") }}
        </p>

        <div v-else class="space-y-5">
        <!-- Full score / unassigned -->
        <div v-if="unassigned.length">
          <h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">{{ t("asset.fullScoreGroup") }}</h3>
          <div class="space-y-2">
            <AssetRow v-for="a in unassigned" :key="a.id" :asset="a" :parts="piece.parts" :editable="true" @changed="load" />
          </div>
        </div>

        <!-- One group per part that has files -->
        <div v-for="g in partGroups" :key="g.part.id">
          <h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">{{ partLabel(g.part) }}</h3>
          <div class="space-y-2">
            <AssetRow v-for="a in g.assets" :key="a.id" :asset="a" :parts="piece.parts" :editable="true" @changed="load" />
          </div>
        </div>
        </div>
      </DropZone>
    </section>

    <!-- Full performance -->
    <section v-if="piece.youtubeUrl" class="mb-8">
      <h2 class="mb-3 text-lg font-semibold">{{ t("piece.fullPerformance") }}</h2>
      <YouTubeEmbed :url="piece.youtubeUrl" />
    </section>
  </div>

  <p v-else class="py-12 text-center text-stone-500">{{ t("errors.notFound") }}</p>
</template>
