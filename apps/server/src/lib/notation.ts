/**
 * MusicXML → engraved PDF, server-side. On upload (or on demand) a `.musicxml`
 * /`.mxl` asset is rendered to a full-score PDF plus one PDF per voice, each
 * stored as a `pdf` asset (the per-voice ones associated to a part). Pure JS —
 * Verovio (WASM) engraves to SVG, svg-to-pdfkit writes the PDF; no system tools.
 */
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import { unzipSync, strFromU8 } from "fflate";
import PDFDocument from "pdfkit";
import SVGtoPDF from "svg-to-pdfkit";

// Verovio's WASM toolkit is ~3 MB and ~1s to init, so build one lazily and reuse
// it. ponytail: single shared instance (requests are short and serialised per
// derive); pool it if notation generation ever runs concurrently and contends.
let toolkitPromise: Promise<any> | null = null;
async function getToolkit() {
  if (!toolkitPromise) {
    toolkitPromise = (async () => {
      const [{ default: createVerovioModule }, { VerovioToolkit }] = await Promise.all([
        import("verovio/wasm"),
        import("verovio/esm"),
      ]);
      return new VerovioToolkit(await createVerovioModule());
    })();
  }
  return toolkitPromise;
}

export interface ScorePart {
  id: string;
  name: string;
}

/** Plain MusicXML text from a buffer, unzipping `.mxl` (the rootfile in the zip). */
export function musicXmlText(buf: Uint8Array): string {
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b; // "PK"
  if (!isZip) return new TextDecoder().decode(buf);
  const files = unzipSync(buf);
  const container = files["META-INF/container.xml"];
  if (container) {
    const m = strFromU8(container).match(/full-path="([^"]+)"/);
    if (m && files[m[1]]) return strFromU8(files[m[1]]);
  }
  // Fallback: first .xml/.musicxml that isn't the container.
  const name = Object.keys(files).find((n) => /\.(musicxml|xml)$/i.test(n) && !n.startsWith("META-INF"));
  if (!name) throw new Error("no MusicXML found inside .mxl");
  return strFromU8(files[name]!);
}

/** The score's voices, in document order, from `<part-list>`. */
export function listParts(xml: string): ScorePart[] {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  return Array.from(doc.getElementsByTagName("score-part")).map((sp, i) => ({
    id: sp.getAttribute("id") || `P${i + 1}`,
    name: sp.getElementsByTagName("part-name")[0]?.textContent?.trim() || sp.getAttribute("id") || `Part ${i + 1}`,
  }));
}

/** A copy of the score keeping only one voice (its `<part>` + `<score-part>`). */
export function extractPart(xml: string, partId: string): string {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  for (const p of Array.from(doc.getElementsByTagName("part")))
    if (p.getAttribute("id") !== partId) p.parentNode?.removeChild(p);
  for (const sp of Array.from(doc.getElementsByTagName("score-part")))
    if (sp.getAttribute("id") !== partId) sp.parentNode?.removeChild(sp);
  return new XMLSerializer().serializeToString(doc);
}

const dim = (svg: string, attr: string): number => Number(svg.match(new RegExp(`${attr}="([\\d.]+)`))?.[1] ?? 0);

/** Engrave MusicXML to a PDF (one PDF page per Verovio page, sized to content). */
export async function renderScorePdf(xml: string): Promise<Buffer> {
  const tk = await getToolkit();
  tk.setOptions({ scale: 40, adjustPageHeight: true, breaks: "auto", header: "none", footer: "none", pageMarginTop: 50, pageMarginBottom: 50 });
  if (!tk.loadData(xml)) throw new Error("Verovio could not parse the MusicXML");
  const pages = tk.getPageCount();

  const doc = new PDFDocument({ autoFirstPage: false, margin: 0 });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  const A4W = 595.28;
  for (let p = 1; p <= pages; p++) {
    const svg = tk.renderToSVG(p);
    const w = dim(svg, "width") || A4W;
    const h = dim(svg, "height") || w * 1.414;
    const pageH = (A4W * h) / w; // keep aspect, fit to A4 width
    doc.addPage({ size: [A4W, pageH], margin: 0 });
    SVGtoPDF(doc, svg, 0, 0, { width: A4W, height: pageH, preserveAspectRatio: "xMidYMid meet" });
  }
  doc.end();
  return done;
}
