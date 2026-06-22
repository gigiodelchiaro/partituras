import { describe, it, expect, beforeEach, beforeAll, afterAll } from "bun:test";
import { rm, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createApp } from "../src/app.ts";
import { config } from "../src/lib/config.ts";
import { makeTestDb, makeUser, req, loginAs, body } from "./helpers.ts";

let db: ReturnType<typeof makeTestDb>;
let app: ReturnType<typeof createApp>;
let cookie: string;
let pieceId: string;

// A tiny but structurally valid PDF.
const PDF_BYTES = new TextEncoder().encode(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n" +
    "2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
    "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n" +
    "xref\n0 4\n0000000000 65535 f \ntrailer<</Root 1 0 R/Size 4>>\n%%EOF\n",
);

let WAV_BYTES: Uint8Array;

beforeAll(async () => {
  // Generate a short real WAV with ffmpeg so the Opus transcode path runs.
  const tmp = join(tmpdir(), `seed-${crypto.randomUUID()}.wav`);
  const proc = Bun.spawn(
    ["ffmpeg", "-f", "lavfi", "-i", "sine=frequency=440:duration=0.2", "-ar", "8000", "-y", tmp],
    { stderr: "pipe" },
  );
  await proc.exited;
  WAV_BYTES = await Bun.file(tmp).bytes();
  await unlink(tmp).catch(() => {});
});

afterAll(async () => {
  await rm(config.uploadsDir, { recursive: true, force: true }).catch(() => {});
});

beforeEach(async () => {
  db = makeTestDb();
  app = createApp(db);
  await makeUser(db, { email: "u@example.com", password: "password1" });
  cookie = await loginAs(app, "u@example.com", "password1");
  const piece = await body(await req(app, "/api/pieces", { body: { title: "Song", ensembleType: "choir" }, cookie }));
  pieceId = piece.id;
});

function upload(kind: string, filename: string, bytes: Uint8Array, type: string, extra: Record<string, string> = {}) {
  const fd = new FormData();
  fd.append("kind", kind);
  fd.append("file", new File([bytes], filename, { type }));
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  return app.request(`/api/pieces/${pieceId}/assets`, { method: "POST", headers: { Cookie: cookie }, body: fd });
}

describe("asset upload + processing", () => {
  it("requires auth", async () => {
    const res = await app.request(`/api/pieces/${pieceId}/assets`, { method: "POST", body: new FormData() });
    expect(res.status).toBe(401);
  });

  it("transcodes audio uploads to Opus (audio/ogg)", async () => {
    const asset = await body(await upload("part_audio", "rehearsal.wav", WAV_BYTES, "audio/wav"));
    expect(asset.mime).toBe("audio/ogg");
    expect(asset.filename.endsWith(".opus")).toBe(true);
    expect(asset.sizeBytes).toBeGreaterThan(0);
    expect(asset.originalSizeBytes).toBe(WAV_BYTES.byteLength);
  });

  it("stores PDFs as application/pdf (compressed or original, whichever is smaller)", async () => {
    const asset = await body(await upload("full_score_pdf", "score.pdf", PDF_BYTES, "application/pdf"));
    expect(asset.mime).toBe("application/pdf");
    expect(asset.kind).toBe("full_score_pdf");
    expect(asset.sizeBytes).toBeGreaterThan(0);
  });

  it("stores MusicXML untouched (passthrough)", async () => {
    const xml = new TextEncoder().encode("<score-partwise></score-partwise>");
    const asset = await body(await upload("musicxml", "song.musicxml", xml, "application/xml"));
    expect(asset.kind).toBe("musicxml");
    expect(asset.sizeBytes).toBe(xml.byteLength);
  });

  it("rejects a file whose extension doesn't match the kind", async () => {
    const res = await upload("part_pdf", "track.mp3", new Uint8Array([1, 2, 3]), "audio/mpeg");
    expect(res.status).toBe(415);
  });

  it("binds an asset to a part when partId is given", async () => {
    const detail = await body(await req(app, `/api/pieces/${pieceId}`, { cookie }));
    const partId = detail.parts[0].id;
    const asset = await body(await upload("part_pdf", "soprano.pdf", PDF_BYTES, "application/pdf", { partId }));
    expect(asset.partId).toBe(partId);
  });
});

describe("asset streaming + delete", () => {
  it("streams the file and supports Range requests", async () => {
    const asset = await body(await upload("full_score_pdf", "score.pdf", PDF_BYTES, "application/pdf"));

    const full = await app.request(`/api/assets/${asset.id}`, { headers: { Cookie: cookie } });
    expect(full.status).toBe(200);
    expect(full.headers.get("Accept-Ranges")).toBe("bytes");

    const partial = await app.request(`/api/assets/${asset.id}`, { headers: { Cookie: cookie, Range: "bytes=0-3" } });
    expect(partial.status).toBe(206);
    expect(partial.headers.get("Content-Range")).toMatch(/^bytes 0-3\//);
    expect((await partial.arrayBuffer()).byteLength).toBe(4);
  });

  it("requires auth to download", async () => {
    const asset = await body(await upload("full_score_pdf", "score.pdf", PDF_BYTES, "application/pdf"));
    expect((await app.request(`/api/assets/${asset.id}`)).status).toBe(401);
  });

  it("deletes the asset and its file", async () => {
    const asset = await body(await upload("full_score_pdf", "score.pdf", PDF_BYTES, "application/pdf"));
    const del = await req(app, `/api/assets/${asset.id}`, { method: "DELETE", cookie });
    expect(del.status).toBe(204);
    expect((await app.request(`/api/assets/${asset.id}`, { headers: { Cookie: cookie } })).status).toBe(404);
    expect(await Bun.file(join(config.uploadsDir, asset.storagePath)).exists()).toBe(false);
  });

  it("removes asset files when the piece is deleted", async () => {
    const asset = await body(await upload("full_score_pdf", "score.pdf", PDF_BYTES, "application/pdf"));
    const path = join(config.uploadsDir, asset.storagePath);
    expect(await Bun.file(path).exists()).toBe(true);
    await req(app, `/api/pieces/${pieceId}`, { method: "DELETE", cookie });
    expect(await Bun.file(path).exists()).toBe(false);
  });
});
