<script setup lang="ts">
/**
 * The one button in the app. Renders a <button>, an <a>, or a <RouterLink>
 * depending on which target prop is passed, so links and actions look identical
 * and every tap target clears 44px.
 */
import { computed } from "vue";
import { RouterLink, type RouteLocationRaw } from "vue-router";
import { Loader2 } from "lucide-vue-next";

const props = withDefaults(
  defineProps<{
    variant?: "primary" | "secondary" | "danger" | "ghost";
    size?: "sm" | "md";
    loading?: boolean;
    disabled?: boolean;
    to?: RouteLocationRaw;
    href?: string;
    download?: boolean;
    type?: "button" | "submit";
  }>(),
  { variant: "primary", size: "md", type: "button" },
);

const tag = computed(() => (props.to ? RouterLink : props.href ? "a" : "button"));

const variants: Record<string, string> = {
  primary: "bg-brand-600 text-white hover:bg-brand-700 shadow-sm",
  secondary:
    "border border-stone-300 text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800",
  danger:
    "border border-red-300 text-red-600 hover:bg-red-50 dark:border-red-900/70 dark:text-red-400 dark:hover:bg-red-950",
  ghost: "text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800",
};

const sizes: Record<string, string> = {
  sm: "min-h-9 gap-1.5 px-3 text-sm",
  md: "min-h-11 gap-2 px-4 text-sm",
};

const classes = computed(() => [
  "inline-flex cursor-pointer select-none items-center justify-center rounded-lg font-medium transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50",
  variants[props.variant],
  sizes[props.size],
]);
</script>

<template>
  <component
    :is="tag"
    :to="to"
    :href="href"
    :download="tag === 'a' && download ? '' : undefined"
    :type="tag === 'button' ? type : undefined"
    :disabled="tag === 'button' ? disabled || loading : undefined"
    :aria-busy="loading || undefined"
    :class="classes"
  >
    <Loader2 v-if="loading" class="size-4 animate-spin" />
    <slot />
  </component>
</template>
