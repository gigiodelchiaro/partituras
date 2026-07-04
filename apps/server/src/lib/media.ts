/**
 * Media processing via system binaries (present in the runtime image): `ffmpeg`,
 * `ghostscript`, plus `pdffonts`/`pdftoppm` (poppler), `convert` (ImageMagick)
 * and `tiff2pdf` (libtiff) for the score-PDF optimiser. These implement the
 * storage strategy: transcode audio to low-bitrate mono Opus, and shrink score
 * PDFs to black/white. See docs/ARCHITECTURE.md and PLAN.md.
 */
import { mkdtemp, rm, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { config } from "./config.ts";

async function run(cmd: string[]): Promise<void> {
  const proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const code = await proc.exited;
  if (code !== 0) {
    const err = await new Response(proc.stderr).text();
    throw new Error(`${cmd[0]} exited ${code}: ${err.slice(-500)}`);
  }
}

async function capture(cmd: string[]): Promise<string> {
  const proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const out = await new Response(proc.stdout).text();
  await proc.exited;
  return out;
}

/**
 * Transcode any audio input to mono Opus at the configured bitrate. Voice
 * rehearsal tracks stay clean at ~40 kbps; `-application audio` (not voip)
 * preserves the harmonic content of singing.
 */
export async function transcodeToOpus(input: string, output: string): Promise<void> {
  await run([
    "ffmpeg",
    "-i", input,
    "-ac", "1",
    "-c:a", "libopus",
    "-b:a", `${config.audioBitrateKbps}k`,
    "-application", "audio",
    "-vn",
    "-y",
    output,
  ]);
}

// ponytail: 300 DPI render + 55% hard threshold for the raster path. Bump DPI or
// nudge the threshold if hairline staff lines drop out on anti-aliased renders.
const RASTER_DPI = "300";
const THRESHOLD = "55%";

/**
 * Does the PDF embed text fonts? `pdffonts` prints a 2-line header then one row
 * per font, so >2 lines means real text → engraved/born-digital (keep it vector).
 * No fonts → a raster score (scan or exported image) → bilevel it.
 */
async function hasFonts(input: string): Promise<boolean> {
  const out = await capture(["pdffonts", input]);
  return out.trim().split("\n").filter(Boolean).length > 2;
}

/** Engraved scores: strip colour to grayscale, keep vectors, downsample any raster. */
async function toGrayscale(input: string, output: string): Promise<void> {
  await run([
    "gs",
    "-sDEVICE=pdfwrite",
    "-dPDFSETTINGS=/ebook",
    "-dCompatibilityLevel=1.5",
    "-sColorConversionStrategy=Gray",
    "-dProcessColorModel=/DeviceGray",
    "-dNOPAUSE",
    "-dBATCH",
    "-dQUIET",
    `-sOutputFile=${output}`,
    input,
  ]);
}

/** Page .pgm files from pdftoppm, ordered by their trailing page number. */
async function orderedPages(dir: string): Promise<string[]> {
  const num = (f: string) => Number(f.match(/(\d+)\.pgm$/)?.[1] ?? 0);
  return (await readdir(dir))
    .filter((f) => f.endsWith(".pgm"))
    .sort((a, b) => num(a) - num(b))
    .map((f) => join(dir, f));
}

/** Raster scores: render gray at 300 DPI, hard-threshold to 1-bit, encode CCITT G4. */
async function toBilevel(input: string, output: string): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "score-"));
  try {
    await run(["pdftoppm", "-gray", "-r", RASTER_DPI, input, join(dir, "p")]);
    const pages = await orderedPages(dir);
    if (pages.length === 0) throw new Error("pdftoppm produced no pages");
    const tif = join(dir, "out.tif");
    await run(["convert", ...pages, "-threshold", THRESHOLD, "-compress", "Group4", tif]);
    await run(["tiff2pdf", "-o", output, tif]);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Optimise a score PDF toward black/white. Engraved (has fonts) → grayscale,
 * vectors preserved; raster (no fonts) → 1-bit CCITT G4. Throws on failure so
 * the caller can fall back to the original; the caller also keeps whichever of
 * {original, optimised} is smaller, which protects against misclassification.
 */
export async function optimizeScorePdf(input: string, output: string): Promise<void> {
  if (await hasFonts(input)) await toGrayscale(input, output);
  else await toBilevel(input, output);
}
