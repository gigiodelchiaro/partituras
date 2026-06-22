import { z } from "zod";
import type { AssetKind } from "../db/schema.ts";
import { HttpError } from "../lib/errors.ts";
import { config } from "../lib/config.ts";

export const assetKindEnum = z.enum(["full_score_pdf", "part_pdf", "part_audio", "musicxml", "other"]);

/** Allowed input extensions per kind (input formats; audio is transcoded). */
const ALLOWED_EXT: Record<AssetKind, string[] | null> = {
  full_score_pdf: [".pdf"],
  part_pdf: [".pdf"],
  part_audio: [".mp3", ".m4a", ".aac", ".wav", ".ogg", ".oga", ".opus", ".webm", ".flac"],
  musicxml: [".xml", ".musicxml", ".mxl"],
  other: null, // anything
};

function ext(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i).toLowerCase() : "";
}

/** Validate an uploaded file's size + extension for the given kind. */
export function validateUpload(kind: AssetKind, filename: string, size: number): void {
  if (size > config.maxUploadBytes) throw new HttpError(413, "errors.fileTooLarge");
  const allowed = ALLOWED_EXT[kind];
  if (allowed && !allowed.includes(ext(filename))) throw new HttpError(415, "errors.invalidFileType");
}
