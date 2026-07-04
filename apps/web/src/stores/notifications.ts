/**
 * Transient toast notifications. Views call `notify.success(...)` /
 * `notify.error(...)`; <ToastHost> renders the queue. All toasts auto-expire
 * (errors linger longer since they matter more); any can be dismissed early.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

export type ToastType = "success" | "error" | "info";
export interface Toast {
  id: number;
  type: ToastType;
  message: string;
}

let seq = 0;

export const useNotifications = defineStore("notifications", () => {
  const toasts = ref<Toast[]>([]);

  function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id);
  }

  function push(type: ToastType, message: string) {
    const id = ++seq;
    toasts.value.push({ id, type, message });
    // Everything auto-dismisses; errors linger longer so they're readable.
    setTimeout(() => dismiss(id), type === "error" ? 8000 : 4000);
    return id;
  }

  return {
    toasts,
    dismiss,
    success: (m: string) => push("success", m),
    error: (m: string) => push("error", m),
    info: (m: string) => push("info", m),
  };
});
