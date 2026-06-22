<script setup lang="ts">
import { ref } from "vue";

defineProps<{ label: string; accept: string; busy?: boolean }>();
const emit = defineEmits<{ (e: "select", file: File): void }>();

const input = ref<HTMLInputElement>();

function onChange(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (file) emit("select", file);
  if (input.value) input.value.value = ""; // allow re-selecting the same file
}
</script>

<template>
  <button
    type="button"
    :disabled="busy"
    class="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
    @click="input?.click()"
  >
    {{ busy ? "…" : label }}
    <input ref="input" type="file" :accept="accept" class="hidden" @change="onChange" />
  </button>
</template>
