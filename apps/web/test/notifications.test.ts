import { describe, it, expect, beforeEach, vi } from "vitest";
import { setActivePinia, createPinia } from "pinia";
import { useNotifications } from "@/stores/notifications";

describe("notifications store", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("pushes a success toast and auto-dismisses it after the timeout", () => {
    vi.useFakeTimers();
    const n = useNotifications();
    n.success("Saved");
    expect(n.toasts).toHaveLength(1);
    expect(n.toasts[0]!.type).toBe("success");
    expect(n.toasts[0]!.message).toBe("Saved");
    vi.advanceTimersByTime(4000);
    expect(n.toasts).toHaveLength(0);
    vi.useRealTimers();
  });

  it("keeps error toasts longer, but still auto-dismisses them", () => {
    vi.useFakeTimers();
    const n = useNotifications();
    n.error("Boom");
    // Still present after the success timeout — errors linger.
    vi.advanceTimersByTime(4000);
    expect(n.toasts).toHaveLength(1);
    // Gone by the longer error timeout.
    vi.advanceTimersByTime(4000);
    expect(n.toasts).toHaveLength(0);
    vi.useRealTimers();
  });

  it("can be dismissed early", () => {
    const n = useNotifications();
    const id = n.error("Boom");
    expect(n.toasts).toHaveLength(1);
    n.dismiss(id);
    expect(n.toasts).toHaveLength(0);
  });
});
