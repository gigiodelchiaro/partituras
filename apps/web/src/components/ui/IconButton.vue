<script setup lang="ts">
/**
 * Square icon-only button. `label` is required and becomes the accessible name
 * (aria-label) + native tooltip, so we never ship a bare glyph again.
 */
import { computed } from "vue";
import { Loader2 } from "lucide-vue-next";

const props = withDefaults(
  defineProps<{
    label: string;
    variant?: "default" | "danger";
    size?: "sm" | "md";
    loading?: boolean;
    disabled?: boolean;
    type?: "button" | "submit";
  }>(),
  { variant: "default", size: "md", type: "button" },
);

const variants: Record<string, string> = {
  default: "text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100",
  danger: "text-red-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950",
};

const classes = computed(() => [
  "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg transition active:scale-95 disabled:pointer-events-none disabled:opacity-50",
  props.size === "sm" ? "size-9" : "size-11",
  variants[props.variant],
]);
</script>

<template>
  <button
    :type="type"
    :disabled="disabled || loading"
    :aria-label="label"
    :title="label"
    :aria-busy="loading || undefined"
    :class="classes"
  >
    <Loader2 v-if="loading" class="size-4 animate-spin" />
    <slot v-else />
  </button>
</template>
