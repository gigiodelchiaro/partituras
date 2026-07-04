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
insensitive) indexing title, composer, arranger, description, **lyrics**,
**biblical_reference** and `tags_text`. It's kept in sync from the application
layer (`lib/search.ts`) on every create/update/delete so `tags_text` can
aggregate a piece's tag names. Free-text queries become AND-prefix matches
(`ave mar` → `"ave"* "mar"*`).

FTS5 can't `ALTER` columns, so when the index's column set is stale (e.g. after
lyrics/biblical_reference were added), `migrate.ts` drops and reindexes it from
the base tables — safe because the index is fully derived data.

## Storage & media processing

Files are never served from a public folder — always streamed through
`GET /api/assets/:id` (auth) or `GET /api/share/:token/assets/:id` (public,
optionally password-gated), both with HTTP **Range** support for audio seeking.

On upload (`lib/storage.ts`):

- **Audio** → transcoded to **mono Opus** at `AUDIO_BITRATE_KBPS` (default 40),
  original discarded. `audio/ogg`.
- **PDF** → recompressed with Ghostscript `/ebook`; the **smaller** of compressed
  vs original is kept (vector PDFs keep their tiny original).
- **MusicXML / other** → stored as-is. A MusicXML upload also **auto-engraves**
  (Verovio → svg-to-pdfkit, pure JS) a full-score PDF plus one PDF per voice,
  stored as `pdf` assets (`derived_from_asset_id` links them, so re-deriving is
  idempotent). `POST /assets/:id/derive` re-runs it for an existing MusicXML.

`original_size_bytes` is recorded to report savings. See PLAN.md "Storage & media
processing" for rationale and numbers.

## Backup & restore

Admin-only maintenance lives under `/api/admin` (`routes/admin.ts`, `lib/backup.ts`):

- `GET /admin/storage` — DB size, uploads size, piece/asset counts (for the Settings page).
- `GET /admin/export` — streams a `.tar.gz` of a consistent SQLite snapshot
  (`VACUUM INTO`, safe while running) plus the `uploads/` tree — the same shape as
  `scripts/backup.sh`.
- `POST /admin/import` — validates an uploaded archive, stages it under
  `<dataDir>/.pending-import/`, then `process.exit(0)`.

The live, open SQLite file can't be overwritten safely, so import never swaps it
in-process. Instead `applyPendingImport()` runs at the very top of `db/client.ts`
**before the connection opens**, atomically moving the staged DB + uploads into
place (and clearing stale `-wal`/`-shm`). The container's `restart: unless-stopped`
brings the process back, which then boots on the restored data. Import size is
bounded by `MAX_UPLOAD_MB`; for very large libraries, restore manually into the
volume instead.

## Share links

`POST /api/pieces/:id/share` creates a token (optional password + expiry).
Public `GET /api/share/:token` returns the piece, or `{requiresPassword:true}`.
`POST /api/share/:token` verifies the password and sets an httpOnly unlock cookie
(HMAC of the token) so the browser can then stream that share's assets.

## Metadata & tags

`routes/meta.ts` (auth-required, mounted at the API root alongside `/ensembles`)
backs the piece form:

- `/languages` — fixed list from `lib/languages.ts` (`{code, labelKey}`); the DB
  stores the code, the UI localises the label. The piece validator constrains
  `language` to these codes.
- `/tags` — distinct tag names **in use**, with counts. Tags are created on save
  and **garbage-collected** by `pruneOrphanTags()` whenever a piece is retagged or
  deleted, so this list never accumulates dead entries.
- `/suggestions` — distinct composer/arranger names for type-ahead reuse.
- `/bible-books` — the Catholic canon (73 books) with Brazilian abbreviations from
  `lib/bible.ts`, the single source of truth for both the reference picker and
  server-side validation. A piece's `biblical_reference` is stored in the
  canonical citation form `[Cf. ]<Abbr> <locus>[; …]` (e.g. `Cf. Mt 5,3-12`) and
  the validator rejects unknown abbreviations or malformed loci.
- `/youtube?url=` — resolves a link's title/author via YouTube's public oEmbed
  endpoint (server-side, so no CORS/key); returns nulls on failure.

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
