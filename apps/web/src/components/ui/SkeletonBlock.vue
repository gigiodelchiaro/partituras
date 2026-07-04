<script setup lang="ts">
/** A single shimmering placeholder bar. Compose these for loading states. */
withDefaults(defineProps<{ width?: string; height?: string; rounded?: string }>(), {
  width: "100%",
  height: "1rem",
  rounded: "rounded",
});
</script>

<template>
  <div
    class="animate-pulse bg-stone-200 dark:bg-stone-800"
    :class="rounded"
    :style="{ width, height }"
    aria-hidden="true"
  />
</template>
