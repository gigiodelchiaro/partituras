/**
 * Promise-based confirmation, replacing window.confirm(). Call `confirm({...})`
 * and await a boolean; <ConfirmDialog> (mounted once in App.vue) reads this
 * shared state and renders the modal. Single dialog at a time, which is all the
 * app needs.
 */
import { ref } from "vue";

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface ConfirmState extends ConfirmOptions {
  open: boolean;
}

const state = ref<ConfirmState>({ open: false, title: "" });
let resolver: ((ok: boolean) => void) | null = null;

export function confirm(options: ConfirmOptions): Promise<boolean> {
  state.value = { ...options, open: true };
  return new Promise<boolean>((resolve) => {
    resolver = resolve;
  });
}

export function resolveConfirm(ok: boolean): void {
  state.value = { ...state.value, open: false };
  resolver?.(ok);
  resolver = null;
}

/** Used by ConfirmDialog. */
export function useConfirmState() {
  return state;
}
