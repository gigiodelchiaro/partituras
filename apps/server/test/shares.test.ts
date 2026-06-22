import { describe, it, expect, beforeEach, afterAll } from "bun:test";
import { rm } from "node:fs/promises";
import { createApp } from "../src/app.ts";
import { config } from "../src/lib/config.ts";
import { shareLinks } from "../src/db/schema.ts";
import { eq } from "drizzle-orm";
import { makeTestDb, makeUser, req, loginAs, body } from "./helpers.ts";

let db: ReturnType<typeof makeTestDb>;
let app: ReturnType<typeof createApp>;
let cookie: string;
let pieceId: string;
let assetId: string;

const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n");

function cookieNamed(res: Response, name: string): string | undefined {
  const raw = res.headers.get("set-cookie");
  const m = raw?.match(new RegExp(`${name}=([^;]*)`));
  return m && m[1] ? `${name}=${m[1]}` : undefined;
}

afterAll(async () => {
  await rm(config.uploadsDir, { recursive: true, force: true }).catch(() => {});
});

beforeEach(async () => {
  db = makeTestDb();
  app = createApp(db);
  await makeUser(db, { email: "u@example.com", password: "password1" });
  cookie = await loginAs(app, "u@example.com", "password1");
  const piece = await body(await req(app, "/api/pieces", { body: { title: "Shared" }, cookie }));
  pieceId = piece.id;
  const fd = new FormData();
  fd.append("kind", "full_score_pdf");
  fd.append("file", new File([PDF], "s.pdf", { type: "application/pdf" }));
  const a = await body(await app.request(`/api/pieces/${pieceId}/assets`, { method: "POST", headers: { Cookie: cookie }, body: fd }));
  assetId = a.id;
});

describe("share creation", () => {
  it("requires auth to create", async () => {
    expect((await req(app, `/api/pieces/${pieceId}/share`, { body: {} })).status).toBe(401);
  });

  it("creates a share link with a public URL", async () => {
    const share = await body(await req(app, `/api/pieces/${pieceId}/share`, { body: {}, cookie }));
    expect(share.token).toBeTruthy();
    expect(share.url).toContain(`/share/${share.token}`);
    expect(share.hasPassword).toBe(false);
  });
});

describe("public view (no password)", () => {
  it("serves the piece and streams its assets without login", async () => {
    const share = await body(await req(app, `/api/pieces/${pieceId}/share`, { body: {}, cookie }));

    const view = await body(await app.request(`/api/share/${share.token}`));
    expect(view.requiresPassword).toBe(false);
    expect(view.piece.title).toBe("Shared");

    const asset = await app.request(`/api/share/${share.token}/assets/${assetId}`);
    expect(asset.status).toBe(200);
  });
});

describe("password-protected share", () => {
  it("gates the piece and assets behind the password", async () => {
    const share = await body(await req(app, `/api/pieces/${pieceId}/share`, { body: { password: "secret123" }, cookie }));
    expect(share.hasPassword).toBe(true);

    // Locked: view says password required, asset blocked.
    const locked = await body(await app.request(`/api/share/${share.token}`));
    expect(locked.requiresPassword).toBe(true);
    expect(locked.piece).toBeUndefined();
    expect((await app.request(`/api/share/${share.token}/assets/${assetId}`)).status).toBe(401);

    // Wrong password.
    const wrong = await app.request(`/api/share/${share.token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "nope" }),
    });
    expect(wrong.status).toBe(401);

    // Correct password sets the unlock cookie and reveals the piece.
    const ok = await app.request(`/api/share/${share.token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "secret123" }),
    });
    expect(ok.status).toBe(200);
    const unlock = cookieNamed(ok, `pshare_${share.token}`);
    expect((await body(ok)).piece.title).toBe("Shared");
    expect(unlock).toBeDefined();

    // With the unlock cookie, assets stream.
    const asset = await app.request(`/api/share/${share.token}/assets/${assetId}`, { headers: { Cookie: unlock! } });
    expect(asset.status).toBe(200);
  });
});

describe("expiry + revoke", () => {
  it("rejects an expired share", async () => {
    const share = await body(await req(app, `/api/pieces/${pieceId}/share`, { body: {}, cookie }));
    await db.update(shareLinks).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(shareLinks.token, share.token));
    expect((await app.request(`/api/share/${share.token}`)).status).toBe(404);
  });

  it("revokes a share", async () => {
    const share = await body(await req(app, `/api/pieces/${pieceId}/share`, { body: {}, cookie }));
    const list = await body(await req(app, `/api/pieces/${pieceId}/shares`, { cookie }));
    expect(list.length).toBe(1);
    const del = await req(app, `/api/shares/${share.id}`, { method: "DELETE", cookie });
    expect(del.status).toBe(204);
    expect((await app.request(`/api/share/${share.token}`)).status).toBe(404);
  });
});
