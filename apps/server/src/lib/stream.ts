/** Stream a file through the API, honouring HTTP Range for seeking/partial GET. */
import type { Context } from "hono";

export function streamFile(c: Context, path: string, mime: string, filename: string): Response {
  const file = Bun.file(path);
  const total = file.size;
  const baseHeaders: Record<string, string> = {
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "Content-Disposition": `inline; filename="${encodeURIComponent(filename)}"`,
  };

  const range = c.req.header("Range");
  if (!range) {
    return new Response(file, { headers: { ...baseHeaders, "Content-Length": String(total) } });
  }

  const m = /bytes=(\d*)-(\d*)/.exec(range);
  const start = m && m[1] ? Number.parseInt(m[1], 10) : 0;
  const end = m && m[2] ? Number.parseInt(m[2], 10) : total - 1;
  if (Number.isNaN(start) || start >= total || end >= total || start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
  }

  return new Response(file.slice(start, end + 1), {
    status: 206,
    headers: {
      ...baseHeaders,
      "Content-Range": `bytes ${start}-${end}/${total}`,
      "Content-Length": String(end - start + 1),
    },
  });
}
