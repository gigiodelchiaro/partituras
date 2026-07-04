import { z } from "zod";
import { LANGUAGE_CODES } from "../lib/languages.ts";
import { isValidBiblicalReference } from "../lib/bible.ts";

// Literal tuple (kept in sync with ENSEMBLE_PRESETS in lib/ensembles.ts) so Zod
// infers the narrow union type that the Drizzle schema expects.
const ensembleEnum = z.enum(["choir", "piano", "ensemble", "other"]);
const optionalText = z.string().trim().max(500).optional();
const tagList = z.array(z.string().trim().min(1).max(60)).max(30).optional();
// A known language code, or "" / omitted — language is optional.
const languageField = z.enum(LANGUAGE_CODES).optional().or(z.literal(""));

export const partInputSchema = z.object({
  label: z.string().trim().min(1).max(80),
  sortOrder: z.number().int().optional(),
});

export const pieceCreateSchema = z.object({
  title: z.string().trim().min(1).max(300),
  composer: optionalText,
  arranger: optionalText,
  lyricist: optionalText,
  language: languageField,
  ensembleType: ensembleEnum.default("choir"),
  description: z.string().trim().max(5000).optional(),
  altTitles: z.string().trim().max(2000).optional(),
  lyrics: z.string().trim().max(20000).optional(),
  biblicalReference: z.string().trim().max(200).refine(isValidBiblicalReference).optional(),
  youtubeUrl: z.string().trim().url().max(500).optional().or(z.literal("")),
  tags: tagList,
  /** If omitted, the ensemble preset's default parts are used. */
  parts: z.array(partInputSchema).max(64).optional(),
});

export const pieceUpdateSchema = pieceCreateSchema.partial().omit({ parts: true });

export const partCreateSchema = partInputSchema;
export const partUpdateSchema = partInputSchema.partial();

export type PieceCreateInput = z.infer<typeof pieceCreateSchema>;
export type PieceUpdateInput = z.infer<typeof pieceUpdateSchema>;
