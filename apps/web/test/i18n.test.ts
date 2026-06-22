import { describe, it, expect } from "vitest";
import ptBR from "../src/i18n/locales/pt-BR.json";
import en from "../src/i18n/locales/en.json";

/** Flatten a nested message object into dotted keys for comparison. */
function keys(obj: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === "object" && v !== null
      ? keys(v as Record<string, unknown>, `${prefix}${k}.`)
      : [`${prefix}${k}`],
  );
}

describe("i18n catalogs", () => {
  it("pt-BR is the default locale and has content", () => {
    expect(ptBR.app.name).toBe("Partituras");
    expect(ptBR.nav.library).toBe("Acervo");
  });

  it("pt-BR and en have identical key sets (no missing translations)", () => {
    expect(keys(en).sort()).toEqual(keys(ptBR).sort());
  });
});
