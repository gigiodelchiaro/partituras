/**
 * Media processing via the system `ffmpeg` and `ghostscript` binaries (present
 * in the runtime image). These implement the storage strategy: transcode audio
 * to low-bitrate mono Opus, and recompress PDFs only when it actually shrinks
 * them. See docs/ARCHITECTURE.md and PLAN.md "Storage & media processing".
 */
import { config } from "./config.ts";

async function run(cmd: string[]): Promise<void> {
  const proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const code = await proc.exited;
  if (code !== 0) {
    const err = await new Response(proc.stderr).text();
    throw new Error(`${cmd[0]} exited ${code}: ${err.slice(-500)}`);
  }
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

/** Recompress a PDF at 150 DPI (/ebook). Caller compares sizes and keeps smaller. */
export async function compressPdf(input: string, output: string): Promise<void> {
  await run([
    "gs",
    "-sDEVICE=pdfwrite",
    "-dPDFSETTINGS=/ebook",
    "-dCompatibilityLevel=1.5",
    "-dNOPAUSE",
    "-dBATCH",
    "-dQUIET",
    `-sOutputFile=${output}`,
    input,
  ]);
}
