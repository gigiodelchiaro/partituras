import { z } from "zod";

export const createShareSchema = z.object({
  password: z.string().min(1).max(200).optional(),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

export const unlockShareSchema = z.object({
  password: z.string().min(1).max(200),
});
