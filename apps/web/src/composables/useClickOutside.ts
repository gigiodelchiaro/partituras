/**
 * Close a popover/dropdown on click outside its element or on Escape. Pass the
 * root element ref and a close callback; listeners attach only while `active` is
 * true, so closed menus cost nothing.
 */
import { watch, onBeforeUnmount, type Ref } from "vue";

export function useClickOutside(el: Ref<HTMLElement | null>, close: () => void, active: Ref<boolean>) {
  function onPointer(e: MouseEvent) {
    if (el.value && !el.value.contains(e.target as Node)) close();
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") close();
  }
  function bind(on: boolean) {
    const fn = on ? document.addEventListener : document.removeEventListener;
    fn("pointerdown", onPointer as EventListener);
    fn("keydown", onKey as EventListener);
  }
  watch(active, (v) => bind(v));
  onBeforeUnmount(() => bind(false));
}
