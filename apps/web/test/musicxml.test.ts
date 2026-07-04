import { describe, it, expect } from "vitest";
import { listParts, staffCounts } from "@/lib/musicxml";

// SATB + a 2-staff Organ — mirrors the real export the player has to handle.
const SCORE = `<?xml version="1.0"?>
<score-partwise>
  <part-list>
    <score-part id="P1"><part-name>Soprano</part-name></score-part>
    <score-part id="P2"><part-name>Alto</part-name></score-part>
    <score-part id="P5"><part-name>Organ</part-name></score-part>
  </part-list>
  <part id="P1"><measure number="1"><note/></measure></part>
  <part id="P2"><measure number="1"><note/></measure></part>
  <part id="P5"><measure number="1"><attributes><staves>2</staves></attributes><note/></measure></part>
</score-partwise>`;

describe("musicxml", () => {
  it("lists voices in document order", () => {
    expect(listParts(SCORE).map((p) => p.name)).toEqual(["Soprano", "Alto", "Organ"]);
  });

  it("counts staves per part, defaulting to 1 (organ reports 2)", () => {
    // Drives the full-score staff→part focus mapping in NotationPlayer.
    expect(staffCounts(SCORE)).toEqual([1, 1, 2]);
  });
});
