<script setup lang="ts">
/** Renders the notification queue. Mount once (App.vue). */
import { useI18n } from "vue-i18n";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-vue-next";
import { useNotifications, type ToastType } from "@/stores/notifications";

const notify = useNotifications();
const { t } = useI18n();

const icons: Record<ToastType, unknown> = { success: CheckCircle2, error: AlertCircle, info: Info };
const accents: Record<ToastType, string> = {
  success: "text-emerald-500",
  error: "text-red-500",
  info: "text-brand-500",
};
</script>

<template>
  <Teleport to="body">
    <div class="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3 sm:items-end sm:px-4">
      <TransitionGroup
        enter-active-class="transition duration-200" enter-from-class="-translate-y-2 opacity-0"
        leave-active-class="transition duration-150" leave-to-class="translate-x-2 opacity-0"
      >
        <div
          v-for="toast in notify.toasts"
          :key="toast.id"
          role="status"
          class="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3 shadow-lg dark:border-stone-700 dark:bg-stone-800"
        >
          <component :is="icons[toast.type]" class="mt-0.5 size-5 shrink-0" :class="accents[toast.type]" />
          <p class="min-w-0 flex-1 text-sm text-stone-700 dark:text-stone-200">{{ toast.message }}</p>
          <button
            type="button"
            :aria-label="t('common.close')"
            class="-m-1 shrink-0 rounded p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
            @click="notify.dismiss(toast.id)"
          >
            <X class="size-4" />
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>
