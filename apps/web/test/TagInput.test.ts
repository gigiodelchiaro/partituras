import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import TagInput from "@/components/ui/TagInput.vue";
import { i18n } from "@/i18n";

const mountTag = (props: { modelValue: string[]; suggestions?: { name: string; count: number }[] }) =>
  mount(TagInput, { props, global: { plugins: [i18n] } });

describe("TagInput", () => {
  it("adds a typed tag on Enter", async () => {
    const w = mountTag({ modelValue: [], suggestions: [] });
    const input = w.find("input");
    await input.setValue("natal");
    await input.trigger("keydown", { key: "Enter" });
    expect(w.emitted("update:modelValue")![0]![0]).toEqual(["natal"]);
  });

  it("does not add duplicate tags", async () => {
    const w = mountTag({ modelValue: ["natal"], suggestions: [] });
    const input = w.find("input");
    await input.setValue("natal");
    await input.trigger("keydown", { key: "Enter" });
    expect(w.emitted("update:modelValue")).toBeUndefined();
  });

  it("removes a tag via its chip button", async () => {
    const w = mountTag({ modelValue: ["a", "b"], suggestions: [] });
    await w.findAll("button")[0]!.trigger("click");
    expect(w.emitted("update:modelValue")![0]![0]).toEqual(["b"]);
  });

  it("adds a suggestion from the dropdown", async () => {
    const w = mountTag({ modelValue: [], suggestions: [{ name: "sacra", count: 3 }] });
    await w.find("input").trigger("focus");
    await w.find("li[role=option]").trigger("mousedown");
    expect(w.emitted("update:modelValue")![0]![0]).toEqual(["sacra"]);
  });

  it("commits the highlighted suggestion via arrow keys, not the typed text", async () => {
    const w = mountTag({
      modelValue: [],
      suggestions: [{ name: "sacra", count: 3 }, { name: "salmo", count: 1 }],
    });
    const input = w.find("input");
    await input.trigger("focus");
    await input.setValue("sa"); // matches both
    await input.trigger("keydown", { key: "ArrowDown" }); // highlight 2nd
    await input.trigger("keydown", { key: "Enter" });
    expect(w.emitted("update:modelValue")![0]![0]).toEqual(["salmo"]);
  });

  it("shows a Create row when the typed text matches nothing", async () => {
    const w = mountTag({ modelValue: [], suggestions: [{ name: "sacra", count: 3 }] });
    await w.find("input").trigger("focus");
    await w.find("input").setValue("novo");
    const opts = w.findAll("li[role=option]");
    expect(opts).toHaveLength(1);
    expect(opts[0]!.text()).toContain("novo");
  });
});
