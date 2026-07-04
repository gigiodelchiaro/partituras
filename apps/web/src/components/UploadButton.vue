<script setup lang="ts">
import { ref } from "vue";
import { Upload, Loader2 } from "lucide-vue-next";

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
    :aria-busy="busy || undefined"
    class="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-stone-300 px-3 text-xs font-medium text-stone-600 transition hover:bg-stone-50 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
    @click="input?.click()"
  >
    <Loader2 v-if="busy" class="size-3.5 animate-spin" />
    <Upload v-else class="size-3.5" />
    {{ label }}
    <input ref="input" type="file" :accept="accept" class="hidden" @change="onChange" />
  </button>
</template>
