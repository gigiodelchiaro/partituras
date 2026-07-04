import { z } from "zod";
import type { AssetKind } from "../db/schema.ts";
import { HttpError } from "../lib/errors.ts";
import { config } from "../lib/config.ts";

export const assetKindEnum = z.enum(["pdf", "audio", "musicxml", "other"]);

/** Allowed input extensions per kind (input formats; audio is transcoded). */
const ALLOWED_EXT: Record<AssetKind, string[] | null> = {
  pdf: [".pdf"],
  audio: [".mp3", ".m4a", ".aac", ".wav", ".ogg", ".oga", ".opus", ".webm", ".flac"],
  musicxml: [".xml", ".musicxml", ".mxl"],
  other: null, // anything
};

/** Reassign an asset to a part: an existing part id, null to unbind, or a new label. */
export const assetUpdateSchema = z
  .object({
    partId: z.string().nullable().optional(),
    newPartLabel: z.string().trim().min(1).max(80).optional(),
  })
  .refine((v) => v.partId !== undefined || v.newPartLabel !== undefined, {
    message: "partId or newPartLabel required",
  });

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
