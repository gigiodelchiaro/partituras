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

// A minimal but valid 2-voice MusicXML for the notation-derive path.
const MUSICXML = new TextEncoder().encode(
  `<?xml version="1.0"?><score-partwise version="3.1"><part-list>` +
    `<score-part id="P1"><part-name>Soprano</part-name></score-part>` +
    `<score-part id="P2"><part-name>Alto</part-name></score-part></part-list>` +
    `<part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>` +
    `<note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><type>quarter</type></note></measure></part>` +
    `<part id="P2"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>` +
    `<note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note></measure></part></score-partwise>`,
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
    const asset = await body(await upload("audio", "rehearsal.wav", WAV_BYTES, "audio/wav"));
    expect(asset.mime).toBe("audio/ogg");
    expect(asset.filename.endsWith(".opus")).toBe(true);
    expect(asset.sizeBytes).toBeGreaterThan(0);
    expect(asset.originalSizeBytes).toBe(WAV_BYTES.byteLength);
  });

  it("stores PDFs as application/pdf (compressed or original, whichever is smaller)", async () => {
    const asset = await body(await upload("pdf", "score.pdf", PDF_BYTES, "application/pdf"));
    expect(asset.mime).toBe("application/pdf");
    expect(asset.kind).toBe("pdf");
    expect(asset.sizeBytes).toBeGreaterThan(0);
  });

  it("stores MusicXML untouched (passthrough)", async () => {
    const xml = new TextEncoder().encode("<score-partwise></score-partwise>");
    const asset = await body(await upload("musicxml", "song.musicxml", xml, "application/xml"));
    expect(asset.kind).toBe("musicxml");
    expect(asset.sizeBytes).toBe(xml.byteLength);
  });

  it("rejects a file whose extension doesn't match the kind", async () => {
    const res = await upload("pdf", "track.mp3", new Uint8Array([1, 2, 3]), "audio/mpeg");
    expect(res.status).toBe(415);
  });

  it("binds an asset to a part when partId is given", async () => {
    const detail = await body(await req(app, `/api/pieces/${pieceId}`, { cookie }));
    const partId = detail.parts[0].id;
    const asset = await body(await upload("pdf", "soprano.pdf", PDF_BYTES, "application/pdf", { partId }));
    expect(asset.partId).toBe(partId);
  });

  it("reassigns an asset: to an existing part, to a new part, and back to none", async () => {
    const detail = await body(await req(app, `/api/pieces/${pieceId}`, { cookie }));
    const partId = detail.parts[0].id;
    const asset = await body(await upload("pdf", "score.pdf", PDF_BYTES, "application/pdf"));
    expect(asset.partId).toBeNull();

    // To an existing part.
    let res = await body(await req(app, `/api/assets/${asset.id}`, { method: "PATCH", body: { partId }, cookie }));
    expect(res.partId).toBe(partId);

    // To a brand-new part (created inline). Use a label the ensemble preset won't seed.
    res = await body(await req(app, `/api/assets/${asset.id}`, { method: "PATCH", body: { newPartLabel: "Descant" }, cookie }));
    const after = await body(await req(app, `/api/pieces/${pieceId}`, { cookie }));
    const descant = after.parts.find((p: any) => p.label === "Descant");
    expect(descant).toBeTruthy();
    expect(res.partId).toBe(descant.id);

    // Back to unassigned.
    res = await body(await req(app, `/api/assets/${asset.id}`, { method: "PATCH", body: { partId: null }, cookie }));
    expect(res.partId).toBeNull();
  });

  it("derives a full-score PDF + per-voice PDFs from MusicXML", async () => {
    const xml = await body(await upload("musicxml", "song.musicxml", MUSICXML, "application/xml"));
    const created = await body(await req(app, `/api/assets/${xml.id}/derive`, { method: "POST", cookie }));
    // 1 full score (no part) + 2 per-voice PDFs.
    expect(created.length).toBe(3);
    expect(created.every((a: any) => a.kind === "pdf" && a.derivedFromAssetId === xml.id)).toBe(true);
    expect(created.filter((a: any) => a.partId === null).length).toBe(1);

    const detail = await body(await req(app, `/api/pieces/${pieceId}`, { cookie }));
    const labels = detail.parts.map((p: any) => p.label);
    expect(labels).toContain("Soprano");
    expect(labels).toContain("Alto");

    // Re-deriving is idempotent (clears the prior set, not piling up).
    const again = await body(await req(app, `/api/assets/${xml.id}/derive`, { method: "POST", cookie }));
    expect(again.length).toBe(3);
    const reloaded = await body(await req(app, `/api/pieces/${pieceId}`, { cookie }));
    expect(reloaded.assets.filter((a: any) => a.derivedFromAssetId === xml.id).length).toBe(3);
  }, 20_000);

  it("rejects reassigning to a part from another piece", async () => {
    const other = (await body(await req(app, "/api/pieces", { body: { title: "Other" }, cookie }))).id;
    const otherDetail = await body(await req(app, `/api/pieces/${other}`, { cookie }));
    const foreignPart = otherDetail.parts[0]?.id;
    const asset = await body(await upload("pdf", "score.pdf", PDF_BYTES, "application/pdf"));
    const res = await req(app, `/api/assets/${asset.id}`, { method: "PATCH", body: { partId: foreignPart }, cookie });
    expect(res.status).toBe(400);
  });
});

describe("asset streaming + delete", () => {
  it("streams the file and supports Range requests", async () => {
    const asset = await body(await upload("pdf", "score.pdf", PDF_BYTES, "application/pdf"));

    const full = await app.request(`/api/assets/${asset.id}`, { headers: { Cookie: cookie } });
    expect(full.status).toBe(200);
    expect(full.headers.get("Accept-Ranges")).toBe("bytes");

    const partial = await app.request(`/api/assets/${asset.id}`, { headers: { Cookie: cookie, Range: "bytes=0-3" } });
    expect(partial.status).toBe(206);
    expect(partial.headers.get("Content-Range")).toMatch(/^bytes 0-3\//);
    expect((await partial.arrayBuffer()).byteLength).toBe(4);
  });

  it("requires auth to download", async () => {
    const asset = await body(await upload("pdf", "score.pdf", PDF_BYTES, "application/pdf"));
    expect((await app.request(`/api/assets/${asset.id}`)).status).toBe(401);
  });

  it("deletes the asset and its file", async () => {
    const asset = await body(await upload("pdf", "score.pdf", PDF_BYTES, "application/pdf"));
    const del = await req(app, `/api/assets/${asset.id}`, { method: "DELETE", cookie });
    expect(del.status).toBe(204);
    expect((await app.request(`/api/assets/${asset.id}`, { headers: { Cookie: cookie } })).status).toBe(404);
    expect(await Bun.file(join(config.uploadsDir, asset.storagePath)).exists()).toBe(false);
  });

  it("removes asset files when the piece is deleted", async () => {
    const asset = await body(await upload("pdf", "score.pdf", PDF_BYTES, "application/pdf"));
    const path = join(config.uploadsDir, asset.storagePath);
    expect(await Bun.file(path).exists()).toBe(true);
    await req(app, `/api/pieces/${pieceId}`, { method: "DELETE", cookie });
    expect(await Bun.file(path).exists()).toBe(false);
  });
});
