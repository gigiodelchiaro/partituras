<script setup lang="ts">
import { assetUrl, formatBytes } from "@/api/assets";
import type { Asset } from "@/types";

defineProps<{ asset: Asset }>();
</script>

<template>
  <div class="flex items-center gap-3">
    <audio :src="assetUrl(asset.id)" controls preload="none" class="h-9 w-full max-w-md" />
    <span class="shrink-0 text-xs text-slate-400">{{ formatBytes(asset.sizeBytes) }}</span>
  </div>
</template>
