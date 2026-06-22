import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import PieceCard from "@/components/PieceCard.vue";
import { i18n } from "@/i18n";
import type { PieceSummary } from "@/types";

const piece: PieceSummary = {
  id: "p1",
  title: "Ave Maria",
  composer: "Schubert",
  arranger: null,
  language: null,
  ensembleType: "choir",
  description: null,
  youtubeUrl: null,
  createdAt: "",
  updatedAt: "",
  tags: ["sacra", "natal"],
  partCount: 4,
};

function mountCard() {
  return mount(PieceCard, {
    props: { piece },
    global: { plugins: [i18n], stubs: { RouterLink: { template: "<a><slot /></a>" } } },
  });
}

describe("PieceCard", () => {
  it("renders title, composer, ensemble label and tags", () => {
    i18n.global.locale.value = "pt-BR";
    const w = mountCard();
    expect(w.text()).toContain("Ave Maria");
    expect(w.text()).toContain("Schubert");
    expect(w.text()).toContain("Coral"); // ensemble.choir in pt-BR
    expect(w.text()).toContain("sacra");
    expect(w.text()).toContain("4");
  });

  it("localises the ensemble label when switching to English", () => {
    i18n.global.locale.value = "en";
    const w = mountCard();
    expect(w.text()).toContain("Choir");
  });
});
