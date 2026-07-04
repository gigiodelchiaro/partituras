import { describe, it, expect } from "vitest";
import { confirm, resolveConfirm, useConfirmState } from "@/composables/useConfirm";

describe("useConfirm", () => {
  it("opens with the given options and resolves true on confirm", async () => {
    const state = useConfirmState();
    const p = confirm({ title: "Delete?", danger: true });
    expect(state.value.open).toBe(true);
    expect(state.value.title).toBe("Delete?");
    expect(state.value.danger).toBe(true);

    resolveConfirm(true);
    expect(state.value.open).toBe(false);
    await expect(p).resolves.toBe(true);
  });

  it("resolves false on cancel", async () => {
    const p = confirm({ title: "Delete?" });
    resolveConfirm(false);
    await expect(p).resolves.toBe(false);
  });
});
