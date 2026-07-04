<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { BookOpen } from "lucide-vue-next";
import { shareAssetUrl } from "@/api/shares";
import type { PieceDetail, Asset } from "@/types";
import AssetRow from "@/components/AssetRow.vue";
import YouTubeEmbed from "@/components/YouTubeEmbed.vue";

/** Read-only render of one piece's assets, scoped to a public share token. Reuses
 *  the editor's AssetRow + layout so the share page stays in lockstep with the main
 *  view: grouped by part (universal files first), notation behind its toggle, PDFs
 *  open in a new tab, audio inline. */
const props = defineProps<{ piece: PieceDetail; token: string }>();
const { t } = useI18n();

const KIND_RANK: Record<Asset["kind"], number> = { musicxml: 0, pdf: 1, audio: 2, other: 3 };
const byKind = (a: Asset[]) => [...a].sort((x, y) => KIND_RANK[x.kind] - KIND_RANK[y.kind]);

// A MusicXML full score covers every voice, so it's always global, never tied to one part.
const isGlobal = (a: Asset) => !a.partId || a.kind === "musicxml";
const inPart = (a: Asset, partId: string) => a.kind !== "musicxml" && a.partId === partId;

const partFilter = ref("");
const partsWithFiles = computed(() => props.piece.parts.filter((p) => props.piece.assets.some((a) => inPart(a, p.id))));
const unassigned = computed(() => byKind(props.piece.assets.filter(isGlobal)));
const partGroups = computed(() =>
  partsWithFiles.value
    .filter((p) => !partFilter.value || p.id === partFilter.value)
    .map((part) => ({ part, assets: byKind(props.piece.assets.filter((a) => inPart(a, part.id))) })),
);
const partLabel = (p: { label: string; canonical?: string | null }) => p.canonical || p.label;
const altTitles = computed(() => (props.piece.altTitles ?? "").split("\n").map((s) => s.trim()).filter(Boolean));
</script>

<template>
  <div>
    <h2 class="text-xl font-bold">{{ piece.title }}</h2>
    <p v-if="altTitles.length" class="mt-1 text-sm text-stone-400">{{ t("piece.alsoKnownAs") }}: {{ altTitles.join(" · ") }}</p>
    <p v-if="piece.composer" class="mt-1 text-stone-500">{{ piece.composer }}</p>
    <p v-if="piece.lyricist" class="mt-1 text-stone-500">{{ t("piece.lyricist") }}: {{ piece.lyricist }}</p>
    <p v-if="piece.biblicalReference" class="mt-1 flex items-center gap-1.5 text-sm text-stone-500">
      <BookOpen class="size-4 shrink-0" /> {{ piece.biblicalReference }}
    </p>

    <section v-if="piece.lyrics" class="mt-6">
      <h3 class="mb-2 text-lg font-semibold">{{ t("piece.lyrics") }}</h3>
      <p class="whitespace-pre-line font-serif leading-relaxed text-stone-700 dark:text-stone-200">{{ piece.lyrics }}</p>
    </section>

    <!-- Filter to one part (global files stay visible) — chips, one click each -->
    <div v-if="partsWithFiles.length" class="mt-6 flex flex-wrap gap-1.5">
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

    <!-- Same grouped AssetRow layout as the main view, read-only and share-scoped -->
    <template
      v-for="group in [{ key: '__full__', label: t('asset.fullScoreGroup'), assets: unassigned }, ...partGroups.map((g) => ({ key: g.part.id, label: partLabel(g.part), assets: g.assets }))]"
      :key="group.key"
    >
      <section v-if="group.assets.length" class="mt-6">
        <h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">{{ group.label }}</h3>
        <div class="space-y-2">
          <AssetRow
            v-for="a in group.assets"
            :key="a.id"
            :asset="a"
            :parts="piece.parts"
            :editable="false"
            :url="shareAssetUrl(token, a.id)"
          />
        </div>
      </section>
    </template>

    <section v-if="piece.youtubeUrl" class="mt-6">
      <h3 class="mb-3 text-lg font-semibold">{{ t("piece.fullPerformance") }}</h3>
      <YouTubeEmbed :url="piece.youtubeUrl" />
    </section>
  </div>
</template>
