import { describe, it, expect, beforeEach, afterAll } from "bun:test";
import { rm } from "node:fs/promises";
import { createApp } from "../src/app.ts";
import { config } from "../src/lib/config.ts";
import { makeTestDb, makeUser, req, loginAs, body } from "./helpers.ts";

let db: ReturnType<typeof makeTestDb>;
let app: ReturnType<typeof createApp>;
let cookie: string;
let pieceA: string;
let pieceB: string;

const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n");

afterAll(async () => {
  await rm(config.uploadsDir, { recursive: true, force: true }).catch(() => {});
});

beforeEach(async () => {
  db = makeTestDb();
  app = createApp(db);
  await makeUser(db, { email: "u@example.com", password: "password1" });
  cookie = await loginAs(app, "u@example.com", "password1");
  pieceA = (await body(await req(app, "/api/pieces", { body: { title: "Kyrie" }, cookie }))).id;
  pieceB = (await body(await req(app, "/api/pieces", { body: { title: "Gloria" }, cookie }))).id;
});

const newPlaylist = (title = "Mass") => req(app, "/api/playlists", { body: { title }, cookie });

describe("playlist CRUD + membership", () => {
  it("requires auth", async () => {
    expect((await req(app, "/api/playlists")).status).toBe(401);
  });

  it("creates, lists, adds pieces in order, reorders and removes", async () => {
    const pl = await body(await newPlaylist());
    expect(pl.title).toBe("Mass");
    expect(pl.pieces).toEqual([]);

    const list = await body(await req(app, "/api/playlists", { cookie }));
    expect(list[0].pieceCount).toBe(0);

    // Add A then B → ordered [A, B].
    await req(app, `/api/playlists/${pl.id}/items`, { body: { pieceId: pieceA }, cookie });
    const withTwo = await body(await req(app, `/api/playlists/${pl.id}/items`, { body: { pieceId: pieceB }, cookie }));
    expect(withTwo.pieces.map((p: any) => p.title)).toEqual(["Kyrie", "Gloria"]);

    // Reorder to [B, A] by item id.
    const ids = withTwo.pieces.map((p: any) => p.itemId).reverse();
    const reordered = await body(await req(app, `/api/playlists/${pl.id}/reorder`, { body: { itemIds: ids }, cookie }));
    expect(reordered.pieces.map((p: any) => p.title)).toEqual(["Gloria", "Kyrie"]);

    // Remove the first item.
    const afterRemove = await body(
      await req(app, `/api/playlists/${pl.id}/items/${reordered.pieces[0].itemId}`, { method: "DELETE", cookie }),
    );
    expect(afterRemove.pieces.map((p: any) => p.title)).toEqual(["Kyrie"]);
  });

  it("adding the same piece twice is a no-op (no duplicate row)", async () => {
    const pl = await body(await newPlaylist());
    await req(app, `/api/playlists/${pl.id}/items`, { body: { pieceId: pieceA }, cookie });
    const again = await body(await req(app, `/api/playlists/${pl.id}/items`, { body: { pieceId: pieceA }, cookie }));
    expect(again.pieces.map((p: any) => p.id)).toEqual([pieceA]);
  });

  it("404s adding a missing piece or to a missing playlist", async () => {
    const pl = await body(await newPlaylist());
    expect((await req(app, `/api/playlists/${pl.id}/items`, { body: { pieceId: "nope" }, cookie })).status).toBe(404);
    expect((await req(app, `/api/playlists/nope/items`, { body: { pieceId: pieceA }, cookie })).status).toBe(404);
  });

  it("?pieceId reports containsPiece per playlist", async () => {
    const pl = await body(await newPlaylist());
    await req(app, `/api/playlists/${pl.id}/items`, { body: { pieceId: pieceA }, cookie });
    const withA = await body(await req(app, `/api/playlists?pieceId=${pieceA}`, { cookie }));
    const withB = await body(await req(app, `/api/playlists?pieceId=${pieceB}`, { cookie }));
    expect(withA.find((p: any) => p.id === pl.id).containsPiece).toBe(true);
    expect(withB.find((p: any) => p.id === pl.id).containsPiece).toBe(false);
  });

  it("deleting a piece removes it from playlists (FK cascade)", async () => {
    const pl = await body(await newPlaylist());
    await req(app, `/api/playlists/${pl.id}/items`, { body: { pieceId: pieceA }, cookie });
    await req(app, `/api/pieces/${pieceA}`, { method: "DELETE", cookie });
    const detail = await body(await req(app, `/api/playlists/${pl.id}`, { cookie }));
    expect(detail.pieces).toEqual([]);
  });
});

describe("playlist sharing", () => {
  it("shares a playlist publicly and streams a member piece's assets", async () => {
    // Give pieceA an asset.
    const fd = new FormData();
    fd.append("kind", "pdf");
    fd.append("file", new File([PDF], "s.pdf", { type: "application/pdf" }));
    const asset = await body(
      await app.request(`/api/pieces/${pieceA}/assets`, { method: "POST", headers: { Cookie: cookie }, body: fd }),
    );

    const pl = await body(await newPlaylist());
    await req(app, `/api/playlists/${pl.id}/items`, { body: { pieceId: pieceA }, cookie });

    const share = await body(await req(app, `/api/playlists/${pl.id}/share`, { body: {}, cookie }));
    expect(share.url).toContain(`/share/${share.token}`);

    const view = await body(await app.request(`/api/share/${share.token}`));
    expect(view.requiresPassword).toBe(false);
    expect(view.targetType).toBe("playlist");
    expect(view.playlist.pieces.map((p: any) => p.title)).toEqual(["Kyrie"]);

    // A member piece's asset streams via the playlist token.
    expect((await app.request(`/api/share/${share.token}/assets/${asset.id}`)).status).toBe(200);
  });

  it("blocks an asset whose piece is not in the shared playlist", async () => {
    const fd = new FormData();
    fd.append("kind", "pdf");
    fd.append("file", new File([PDF], "s.pdf", { type: "application/pdf" }));
    const outsider = await body(
      await app.request(`/api/pieces/${pieceB}/assets`, { method: "POST", headers: { Cookie: cookie }, body: fd }),
    );

    const pl = await body(await newPlaylist());
    await req(app, `/api/playlists/${pl.id}/items`, { body: { pieceId: pieceA }, cookie });
    const share = await body(await req(app, `/api/playlists/${pl.id}/share`, { body: {}, cookie }));

    expect((await app.request(`/api/share/${share.token}/assets/${outsider.id}`)).status).toBe(404);
  });

  it("deleting a playlist drops its share links", async () => {
    const pl = await body(await newPlaylist());
    const share = await body(await req(app, `/api/playlists/${pl.id}/share`, { body: {}, cookie }));
    await req(app, `/api/playlists/${pl.id}`, { method: "DELETE", cookie });
    expect((await app.request(`/api/share/${share.token}`)).status).toBe(404);
  });
});
