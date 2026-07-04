<script setup lang="ts">
import SkeletonBlock from "./SkeletonBlock.vue";
</script>

<template>
  <div class="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
    <div class="flex items-start justify-between gap-2">
      <SkeletonBlock width="60%" height="1.1rem" />
      <SkeletonBlock width="3.5rem" height="1.1rem" rounded="rounded-full" />
    </div>
    <SkeletonBlock width="40%" height="0.8rem" class="mt-3" />
    <div class="mt-4 flex gap-1.5">
      <SkeletonBlock width="3rem" height="0.9rem" />
      <SkeletonBlock width="2.5rem" height="0.9rem" />
    </div>
  </div>
</template>
