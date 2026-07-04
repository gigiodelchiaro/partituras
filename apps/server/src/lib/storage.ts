/**
 * Upload storage + on-upload media processing. Audio is transcoded to mono Opus
 * and PDFs are recompressed when that shrinks them; everything else is stored
 * as-is. Files live under `<uploadsDir>/<pieceId>/<uuid>.<ext>`; the DB stores a
 * path *relative* to uploadsDir so the volume can be remounted anywhere.
 */
import { mkdir, rename, unlink, stat, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, extname, basename } from "node:path";
import { tmpdir } from "node:os";
import type { AssetKind } from "../db/schema.ts";
import { config } from "./config.ts";
import { transcodeToOpus, optimizeScorePdf } from "./media.ts";

export interface StoredFile {
  /** Path relative to uploadsDir, stored in assets.storage_path. */
  storagePath: string;
  filename: string;
  mime: string;
  sizeBytes: number;
  originalSizeBytes: number;
}

type Category = "audio" | "pdf" | "passthrough";

function categoryFor(kind: AssetKind): Category {
  if (kind === "audio") return "audio";
  if (kind === "pdf") return "pdf";
  return "passthrough";
}

/** Resolve a stored (relative) path to an absolute path on disk. */
export function absolutePath(storagePath: string): string {
  return join(config.uploadsDir, storagePath);
}

function safeBase(name: string): string {
  return basename(name).replace(/[/\\]/g, "_") || "file";
}

function withExt(name: string, ext: string): string {
  const base = safeBase(name);
  return base.toLowerCase().endsWith(ext) ? base : `${base.replace(/\.[^.]+$/, "")}${ext}`;
}

async function fileSize(path: string): Promise<number> {
  return (await stat(path)).size;
}

export interface ProcessInput {
  pieceId: string;
  kind: AssetKind;
  originalName: string;
  mime: string;
  bytes: Uint8Array | ArrayBuffer;
}

/** Process + store one upload, returning the row metadata to persist. */
export async function processUpload(input: ProcessInput): Promise<StoredFile> {
  const data = input.bytes instanceof Uint8Array ? input.bytes : new Uint8Array(input.bytes);
  const originalSizeBytes = data.byteLength;
  const id = crypto.randomUUID();
  const category = categoryFor(input.kind);

  const storageDir = join(config.uploadsDir, input.pieceId);
  await mkdir(storageDir, { recursive: true });
  const rel = (file: string) => join(input.pieceId, file);

  if (category === "audio") {
    const tmpIn = join(tmpdir(), `${id}${extname(input.originalName) || ".audio"}`);
    const dest = join(storageDir, `${id}.opus`);
    await writeFile(tmpIn, data);
    try {
      await transcodeToOpus(tmpIn, dest);
    } finally {
      await unlink(tmpIn).catch(() => {});
    }
    return {
      storagePath: rel(`${id}.opus`),
      filename: withExt(input.originalName, ".opus"),
      mime: "audio/ogg",
      sizeBytes: await fileSize(dest),
      originalSizeBytes,
    };
  }

  if (category === "pdf") {
    const tmpIn = join(tmpdir(), `${id}.pdf`);
    const tmpOut = join(tmpdir(), `${id}.min.pdf`);
    const dest = join(storageDir, `${id}.pdf`);
    await writeFile(tmpIn, data);
    try {
      let chosen = tmpIn;
      try {
        await optimizeScorePdf(tmpIn, tmpOut);
        if (existsSync(tmpOut) && (await fileSize(tmpOut)) < originalSizeBytes) chosen = tmpOut;
      } catch {
        // Optimiser failed (odd PDF, or a tool missing) — fall back to the original.
        chosen = tmpIn;
      }
      await rename(chosen, dest).catch(async () => {
        // rename across filesystems can fail; fall back to copy.
        await writeFile(dest, await Bun.file(chosen).bytes());
      });
    } finally {
      await unlink(tmpIn).catch(() => {});
      await unlink(tmpOut).catch(() => {});
    }
    return {
      storagePath: rel(`${id}.pdf`),
      filename: withExt(input.originalName, ".pdf"),
      mime: "application/pdf",
      sizeBytes: await fileSize(dest),
      originalSizeBytes,
    };
  }

  // passthrough (musicxml / other)
  const ext = extname(input.originalName) || "";
  const dest = join(storageDir, `${id}${ext}`);
  await writeFile(dest, data);
  return {
    storagePath: rel(`${id}${ext}`),
    filename: safeBase(input.originalName),
    mime: input.mime || "application/octet-stream",
    sizeBytes: originalSizeBytes,
    originalSizeBytes,
  };
}

/** Persist already-final bytes (e.g. a generated PDF) under a piece; no processing. */
export async function storeBytes(pieceId: string, bytes: Uint8Array, ext: string): Promise<{ storagePath: string; sizeBytes: number }> {
  const id = crypto.randomUUID();
  await mkdir(join(config.uploadsDir, pieceId), { recursive: true });
  const rel = join(pieceId, `${id}${ext}`);
  await writeFile(join(config.uploadsDir, rel), bytes);
  return { storagePath: rel, sizeBytes: bytes.byteLength };
}

/** Remove a stored file (best-effort). */
export async function deleteFile(storagePath: string): Promise<void> {
  await unlink(absolutePath(storagePath)).catch(() => {});
}

/** Remove an entire piece's upload directory (after its row + cascade delete). */
export async function deletePieceFiles(pieceId: string): Promise<void> {
  await rm(join(config.uploadsDir, pieceId), { recursive: true, force: true }).catch(() => {});
}
