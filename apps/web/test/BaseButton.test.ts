import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import BaseButton from "@/components/ui/BaseButton.vue";

describe("BaseButton", () => {
  it("renders a <button> by default and disables it while loading", () => {
    const w = mount(BaseButton, {
      props: { loading: true },
      slots: { default: "Save" },
      global: { stubs: { RouterLink: true } },
    });
    expect(w.element.tagName).toBe("BUTTON");
    expect((w.element as HTMLButtonElement).disabled).toBe(true);
    expect(w.text()).toContain("Save");
  });

  it("applies the danger variant classes", () => {
    const w = mount(BaseButton, {
      props: { variant: "danger" },
      slots: { default: "Delete" },
      global: { stubs: { RouterLink: true } },
    });
    expect(w.classes().some((c) => c.includes("red"))).toBe(true);
  });
});
