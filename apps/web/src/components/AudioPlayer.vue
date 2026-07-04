<script setup lang="ts">
import { computed } from "vue";
import { assetUrl, formatBytes } from "@/api/assets";
import type { Asset } from "@/types";

const props = defineProps<{ asset: Asset; url?: string }>();
const src = computed(() => props.url ?? assetUrl(props.asset.id));
</script>

<template>
  <div class="flex items-center gap-3">
    <audio :src="src" controls preload="none" class="h-9 w-full max-w-md" />
    <span class="shrink-0 text-xs text-stone-400">{{ formatBytes(asset.sizeBytes) }}</span>
  </div>
</template>
