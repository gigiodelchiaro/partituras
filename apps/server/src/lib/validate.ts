/** Parse untrusted input with a Zod schema, throwing a localised 400 on failure. */
import type { ZodTypeAny, z } from "zod";
import { HttpError } from "./errors.ts";

export function parse<S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) throw new HttpError(400, "errors.validation");
  return result.data;
}
