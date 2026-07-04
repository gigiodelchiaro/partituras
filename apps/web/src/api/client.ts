/**
 * Thin fetch wrapper around the JSON API. Always sends the session cookie and
 * the current UI locale (so the backend can localise error messages), and
 * normalises errors into a typed `ApiError` carrying the backend message key.
 */
import { i18n } from "../i18n";

export class ApiError extends Error {
  constructor(
    public status: number,
    /** Stable message key from the backend, e.g. "errors.unauthorized". */
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "ApiError";
  }
}

type Options = Omit<RequestInit, "body"> & { body?: unknown; raw?: boolean };

async function request<T>(path: string, opts: Options = {}): Promise<T> {
  const { body, raw, headers, ...rest } = opts;
  const isForm = body instanceof FormData;

  const res = await fetch(`/api${path}`, {
    ...rest,
    credentials: "include",
    headers: {
      "Accept-Language": i18n.global.locale.value,
      ...(isForm ? {} : body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: isForm ? (body as FormData) : body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    let code = "errors.generic";
    let message: string | undefined;
    try {
      const data = await res.json();
      code = data.code ?? code;
      message = data.message;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, code, message);
  }

  if (raw) return res as unknown as T;
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/**
 * Multipart upload with progress. fetch() can't report upload progress, so this
 * uses XMLHttpRequest — same cookie/locale/error contract as `request`.
 */
export function uploadWithProgress<T>(path: string, form: FormData, onProgress?: (pct: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api${path}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Accept-Language", i18n.global.locale.value);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.responseText ? (JSON.parse(xhr.responseText) as T) : (undefined as T));
        return;
      }
      let code = "errors.generic";
      let message: string | undefined;
      try {
        const d = JSON.parse(xhr.responseText);
        code = d.code ?? code;
        message = d.message;
      } catch {
        /* non-JSON error body */
      }
      reject(new ApiError(xhr.status, code, message));
    };
    xhr.onerror = () => reject(new ApiError(0, "errors.generic"));
    xhr.send(form);
  });
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body }),
  del: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  upload: <T>(path: string, form: FormData) => request<T>(path, { method: "POST", body: form }),
};
