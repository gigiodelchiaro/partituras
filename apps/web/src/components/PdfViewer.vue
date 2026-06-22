<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from "vue";
import { useI18n } from "vue-i18n";
// Lazy: pdf.js (~800 KB gzip) loads only when a PDF is actually opened.
const VuePdfEmbed = defineAsyncComponent(() => import("vue-pdf-embed"));
import { assetUrl, formatBytes } from "@/api/assets";
import type { Asset } from "@/types";

const props = defineProps<{ asset: Asset; url?: string }>();
const { t } = useI18n();

const src = computed(() => props.url ?? assetUrl(props.asset.id));

// Render lazily so a piece with many part PDFs doesn't load them all at once.
const open = ref(false);
</script>

<template>
  <div class="rounded-lg border border-slate-200 dark:border-slate-800">
    <div class="flex items-center gap-2 px-3 py-2">
      <span class="text-sm font-medium">{{ asset.filename }}</span>
      <span class="text-xs text-slate-400">{{ formatBytes(asset.sizeBytes) }}</span>
      <button type="button" class="ml-auto text-sm text-indigo-600 hover:underline" @click="open = !open">
        {{ open ? t("common.back") : t("asset.pdf") }}
      </button>
      <a :href="src" target="_blank" rel="noopener" class="text-sm text-slate-500 hover:underline">↓</a>
    </div>
    <div v-if="open" class="max-h-[70vh] overflow-auto border-t border-slate-200 bg-slate-100 p-2 dark:border-slate-800 dark:bg-slate-950">
      <VuePdfEmbed :source="src" />
    </div>
  </div>
</template>
