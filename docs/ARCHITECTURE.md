# Architecture

Developer-facing overview of Partituras. For the build plan see `../PLAN.md`; for
end users see `USER_GUIDE.pt-BR.md`.

## Overview

A private, invite-only app for sharing music scores with a choir. The defining
concept is the **part structure**: a piece is a *full score* plus individual
*parts*, where each part can have its own PDF and rehearsal audio, plus a YouTube
link to the full performance. "Part" is generic so the same model serves choir
voices today and other ensembles/instruments later.

## Stack

| Layer    | Choice |
|----------|--------|
| Runtime  | Bun |
| API      | Hono |
| DB       | SQLite via `bun:sqlite` + Drizzle ORM; FTS5 for search |
| Frontend | Vue 3 `<script setup>`, Vite, TypeScript, Tailwind, Pinia, Vue Router |
| i18n     | vue-i18n (frontend) + a small catalog (backend); **pt-BR default** |
| Media    | `ffmpeg` (audio → Opus) + `ghostscript` (PDF compression) |
| Tests    | `bun:test` (server) + Vitest + happy-dom (web) |

The server serves the JSON API under `/api/*` and, in production, the built SPA
from the same port (`apps/server/src/index.ts`).

## Repository layout

```
apps/server   Hono API, Drizzle schema, media processing
apps/web      Vue SPA
docs          this file + the pt-BR user guide
data          gitignored volume: db.sqlite + uploads/
```

## Module boundaries (server)

- `db/schema.ts` — Drizzle tables + the FTS5 DDL. Single source of truth.
- `db/client.ts` — `createDb()` wraps a `bun:sqlite` connection (WAL, FKs). Tests
  inject an in-memory DB built by the same migrations.
- `lib/` — framework-agnostic logic:
  - `config.ts` typed env; `password.ts` argon2id; `session.ts` cookie sessions;
    `tokens.ts` random tokens; `i18n.ts` + `errors.ts` localised errors.
  - `ensembles.ts` — **the only place** that knows specific voicings; maps an
    `ensemble_type` to default part labels. Adding an ensemble is a change here.
  - `search.ts` — FTS index sync + query; `pieces.ts` — tag sync + detail/list.
  - `media.ts` — ffmpeg/gs wrappers; `storage.ts` — upload pipeline; `stream.ts`
    — Range-aware file streaming; `shares.ts` — public share access control.
- `routes/` — thin Hono routers; one per resource. `app.ts` wires them and the
  central error handler; `index.ts` adds Bun-only concerns (static SPA, serve).
- `middleware/auth.ts` — `loadUser` (per request) + `requireAuth`/`requireAdmin`.

The Hono context carries `{ db, locale, user?, session? }` (`types.ts`), so the
same app can be built against a test DB.

## Data model

```
users · invites · sessions
pieces · tags (+ piece_tags) · parts · assets · share_links · pieces_fts (FTS5)
```

- A **piece** has many **parts** (generic; choir → S/A/T/B by preset).
- An **asset** is polymorphic: `part_id` null = piece-level (full score / MusicXML),
  set = belongs to a part. `kind ∈ {full_score_pdf, part_pdf, part_audio,
  musicxml, other}`.
- `assets.storage_path` is **relative** to the uploads dir so the volume can be
  remounted anywhere.

## Auth & sessions

Cookie sessions: a random opaque token in an httpOnly cookie maps to a `sessions`
row (30-day TTL, sliding renewal). Passwords use Bun's built-in argon2id.
Registration is invite-gated; the first admin is bootstrapped from `ADMIN_*` env
on first run. API errors are returned as stable **codes** plus a message
localised from `Accept-Language`.

## Search

`pieces_fts` is an FTS5 table (`unicode61 remove_diacritics 2` — accent
insensitive). It's kept in sync from the application layer (`lib/search.ts`) on
every create/update/delete so `tags_text` can aggregate a piece's tag names.
Free-text queries become AND-prefix matches (`ave mar` → `"ave"* "mar"*`).

## Storage & media processing

Files are never served from a public folder — always streamed through
`GET /api/assets/:id` (auth) or `GET /api/share/:token/assets/:id` (public,
optionally password-gated), both with HTTP **Range** support for audio seeking.

On upload (`lib/storage.ts`):

- **Audio** → transcoded to **mono Opus** at `AUDIO_BITRATE_KBPS` (default 40),
  original discarded. `audio/ogg`.
- **PDF** → recompressed with Ghostscript `/ebook`; the **smaller** of compressed
  vs original is kept (vector PDFs keep their tiny original).
- **MusicXML / other** → stored as-is.

`original_size_bytes` is recorded to report savings. See PLAN.md "Storage & media
processing" for rationale and numbers.

## Share links

`POST /api/pieces/:id/share` creates a token (optional password + expiry).
Public `GET /api/share/:token` returns the piece, or `{requiresPassword:true}`.
`POST /api/share/:token` verifies the password and sets an httpOnly unlock cookie
(HMAC of the token) so the browser can then stream that share's assets.

## Frontend

- Pinia stores: `auth` (session) and `pieces` (list/filters + CRUD).
- API client (`api/client.ts`) sends the cookie + `Accept-Language` and
  normalises errors to a typed `ApiError` carrying the backend code.
- `PartPanel` is ensemble-agnostic and reused for every part; `ShareView`
  re-renders pieces read-only using token-scoped asset URLs.
- pdf.js (`vue-pdf-embed`) is lazily imported so it loads only when a PDF opens.

## Testing

- Server: `bun:test` with an in-memory SQLite per file (`test/helpers.ts`),
  exercising routes via `app.request()`. Media tests run real ffmpeg/gs. Uploads
  go to an isolated `DATA_DIR=./data/test`.
- Web: Vitest + happy-dom + `@vue/test-utils`; i18n catalogs are checked for key
  parity so translations never drift.
- `bun run test` runs both. `tsc`/`vue-tsc` typecheck both packages.

## Why server tests use `bun:test`

`bun:sqlite` only exists in the Bun runtime, and Vitest's workers run under Node —
so the server package uses Bun's native (Vitest-compatible) test runner while the
web package stays on Vitest.

## Deployment

Multi-stage Docker image (build web + server, runtime adds `ffmpeg` +
`ghostscript`); Compose mounts `./data` for the SQLite file + uploads, with Caddy
for automatic HTTPS. See `docker-compose.yml` and the README.
