/**
 * Typed HTTP errors. Routes throw `HttpError` with a stable message *code*;
 * the central error handler (in `app.ts`) turns it into a localised JSON body
 * `{ code, message }`.
 */
import type { ContentfulStatusCode } from "hono/utils/http-status";

export class HttpError extends Error {
  constructor(
    public status: ContentfulStatusCode,
    public code: string,
  ) {
    super(code);
    this.name = "HttpError";
  }
}

export const unauthorized = () => new HttpError(401, "errors.unauthorized");
export const forbidden = () => new HttpError(403, "errors.forbidden");
export const notFound = () => new HttpError(404, "errors.notFound");
export const badRequest = (code = "errors.validation") => new HttpError(400, code);
