/**
 * Browser-side MusicXML helpers: get the plain XML from a file (unzipping `.mxl`),
 * list voices, and count each part's staves (to map full-score staves → parts for
 * the focus view). Uses the native DOMParser — no dependency.
 */
import { unzipSync, strFromU8 } from "fflate";

export interface ScorePart {
  id: string;
  name: string;
}

/** Plain MusicXML text from raw bytes, unzipping `.mxl` (zip) when needed. */
export function xmlTextFromBytes(buf: Uint8Array): string {
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b; // "PK"
  if (!isZip) return new TextDecoder().decode(buf);
  const files = unzipSync(buf);
  const container = files["META-INF/container.xml"];
  const root = container && strFromU8(container).match(/full-path="([^"]+)"/)?.[1];
  const name = (root && files[root] && root) || Object.keys(files).find((n) => /\.(musicxml|xml)$/i.test(n) && !n.startsWith("META-INF"));
  if (!name) throw new Error("no MusicXML inside .mxl");
  return strFromU8(files[name]!);
}

const parse = (xml: string) => new DOMParser().parseFromString(xml, "application/xml");

export function listParts(xml: string): ScorePart[] {
  return Array.from(parse(xml).getElementsByTagName("score-part")).map((sp, i) => ({
    id: sp.getAttribute("id") || `P${i + 1}`,
    name: sp.querySelector("part-name")?.textContent?.trim() || sp.getAttribute("id") || `Part ${i + 1}`,
  }));
}

/** Staff count per part, in document order (multi-staff parts like a piano/organ
 *  report >1). Used to map the full score's staves back to their parts. */
export function staffCounts(xml: string): number[] {
  return Array.from(parse(xml).getElementsByTagName("part")).map((part) => {
    const n = parseInt(part.querySelector("staves")?.textContent ?? "1", 10);
    return n > 0 ? n : 1;
  });
}
