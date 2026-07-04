<script setup lang="ts">
/**
 * Accessible modal: teleported to <body>, closes on Esc / backdrop click,
 * traps initial focus and restores it on close, and locks background scroll.
 */
import { nextTick, ref, watch } from "vue";
import { X } from "lucide-vue-next";
import IconButton from "./IconButton.vue";

const props = withDefaults(
  defineProps<{ open: boolean; title?: string; closeLabel?: string; size?: "md" | "full" }>(),
  { size: "md" },
);
const emit = defineEmits<{ (e: "close"): void }>();

const panel = ref<HTMLElement>();
let lastFocused: HTMLElement | null = null;

watch(
  () => props.open,
  (open) => {
    if (typeof document === "undefined") return;
    document.body.style.overflow = open ? "hidden" : "";
    if (open) {
      lastFocused = document.activeElement as HTMLElement;
      nextTick(() => panel.value?.focus());
    } else {
      lastFocused?.focus?.();
    }
  },
);

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Escape") emit("close");
}
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition" enter-from-class="opacity-0" leave-active-class="transition" leave-to-class="opacity-0"
    >
      <div
        v-if="open"
        class="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 backdrop-blur-sm sm:items-center sm:p-4"
        @click.self="emit('close')"
        @keydown="onKeydown"
      >
        <div
          ref="panel"
          tabindex="-1"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          :class="[
            'flex w-full flex-col overflow-hidden bg-white shadow-xl outline-none dark:bg-stone-900',
            size === 'full'
              ? 'h-[100dvh] sm:h-[92vh] sm:max-w-5xl sm:rounded-2xl'
              : 'max-h-[90vh] rounded-t-2xl sm:max-w-lg sm:rounded-2xl',
          ]"
        >
          <header v-if="title || $slots.header" class="flex items-center gap-3 border-b border-stone-200 px-4 py-3 dark:border-stone-800">
            <slot name="header"><h2 class="text-base font-semibold">{{ title }}</h2></slot>
            <IconButton :label="closeLabel ?? 'Close'" size="sm" class="ml-auto" @click="emit('close')">
              <X class="size-5" />
            </IconButton>
          </header>
          <div class="min-h-0 flex-1 overflow-auto"><slot /></div>
          <footer v-if="$slots.footer" class="border-t border-stone-200 px-4 py-3 dark:border-stone-800"><slot name="footer" /></footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
