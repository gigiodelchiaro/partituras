<script setup lang="ts">
/** Wraps content in a dashed drop target; emits dropped files. */
import { ref } from "vue";

const emit = defineEmits<{ (e: "files", files: File[]): void }>();
const over = ref(false);

function onDrop(e: DragEvent) {
  over.value = false;
  const files = Array.from(e.dataTransfer?.files ?? []);
  if (files.length) emit("files", files);
}
</script>

<template>
  <div
    class="rounded-lg border-2 border-dashed transition"
    :class="over ? 'border-brand-400 bg-brand-50/60 dark:border-brand-500 dark:bg-brand-950/30' : 'border-transparent'"
    @dragover.prevent="over = true"
    @dragleave.prevent="over = false"
    @drop.prevent="onDrop"
  >
    <slot :over="over" />
  </div>
</template>
