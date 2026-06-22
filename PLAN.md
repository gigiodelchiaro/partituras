# Plan: "Partituras" — a self-hosted choir score-sharing app

## Context

You want a private app to share music scores with a choir, running on your spare
server. The defining requirement is the **part structure**: a single piece isn't
one PDF — it's a *full score* plus *individual parts*, where each part can have its
own PDF **and** its own rehearsal audio track, plus a YouTube link to the full
performance. For a choir those parts are voices (Soprano/Alto/Tenor/Bass); the same
structure must **expand to other ensembles/instruments** (piano, strings, etc.)
without redesign — so "part" is the generic abstraction and "choir voices" is just
one preset. Access is **invite-only** (no public sign-up). You also want
organize/search and per-piece share links.

Stack chosen: **Bun + TypeScript** backend, **Vue 3** frontend. This plan reflects
that, with pragmatic, low-maintenance choices for a small self-hosted server.

Additional cross-cutting requirements:
- **i18n**: interface fully translatable, **pt-BR as the default**, switchable
  language. Both frontend and backend (API messages) are localizable.
- **Testing**: **Vitest** throughout — new tests written alongside each milestone,
  not bolted on at the end.
- **Documentation**: well-documented for *you, the developer* (README, architecture
  docs, inline JSDoc) **and** an end-user guide (in pt-BR).
- **Modularity**: keep the domain modular so the choir → multi-instrument expansion
  changes little.

This is a greenfield project — the working directory is empty.

---

## Architecture at a glance

- **Monorepo** with Bun workspaces: `apps/server` (API) + `apps/web` (Vue SPA).
- **Backend**: Bun + [Hono](https://hono.dev) (Bun-native, tiny, great middleware).
- **DB**: SQLite via `bun:sqlite`, accessed through **Drizzle ORM** (type-safe,
  migrations). One file on disk — ideal for a spare server, trivial backups.
- **Search**: SQLite **FTS5** virtual table over piece metadata.
- **Auth**: cookie sessions + `Bun.password` (argon2id, built in). Invite tokens.
- **File storage**: local disk volume; files streamed through the API with
  auth/permission checks (never served directly from a public folder). Media is
  optimized on upload (see **Storage & media processing**).
- **Frontend**: Vue 3 `<script setup>` + Vite + TypeScript, Vue Router, Pinia,
  Tailwind CSS, **vue-i18n** (pt-BR default, switchable). PDF viewing via
  `vue-pdf-embed` (pdf.js). Native `<audio>` for rehearsal tracks, YouTube
  `<iframe>` embed for the full performance.
- **Testing**: **Vitest** for both server (unit/integration on Hono routes with an
  in-memory SQLite) and web (component/store tests via `@vue/test-utils` +
  happy-dom). Tests accompany each milestone.
- **Docs**: developer docs (`README.md`, `docs/ARCHITECTURE.md`, JSDoc on modules)
  + an end-user guide `docs/USER_GUIDE.pt-BR.md`.
- **Deploy**: Docker Compose — one app container (Bun serves built Vue static
  assets *and* the API on a single port) behind **Caddy** for automatic HTTPS.

---

## Data model (Drizzle schema)

A generic **`parts`** concept (not "voices") plus a polymorphic `assets` table is
the key to both the choir structure *and* the multi-instrument expansion. A piece
has many parts; each part is one row whose `label` comes from an `ensemble_type`
preset (choir → S/A/T/B; piano → solo; string quartet → Vln I/II/Vla/Vc; …). Each
part owns its files via `assets`. Adding a new ensemble = adding a preset, no
schema change.

```
users        id, email, name, password_hash, role(admin|member), created_at
invites      id, token, email?, created_by, expires_at, used_at?
sessions     id, user_id, expires_at            (cookie -> session id)

pieces       id, title, composer?, arranger?, language?,
             ensemble_type(choir|piano|ensemble|other), description?,
             youtube_url?, created_by, created_at, updated_at
tags         id, name                            (+ piece_tags join table)

parts        id, piece_id, label, sort_order
             label e.g. "Soprano"/"Alto"/... (choir) or "Piano"/"Violin I" (others)

assets       id, piece_id, part_id?, kind, filename, storage_path,
             mime, size_bytes, created_at
             kind ∈ { full_score_pdf, part_pdf, part_audio, musicxml, other }
             part_id null = piece-level asset (e.g. full score); set = belongs to a part

share_links  id, piece_id, token, password_hash?, expires_at?, created_by, created_at

pieces_fts   FTS5(title, composer, arranger, description, tags)  -- synced via triggers
```

Ensemble presets live in a small **config module** (`lib/ensembles.ts`) mapping
`ensemble_type → default part labels`, so the UI can offer "Add choir piece" /
"Add piano piece" and pre-fill parts. A "piece detail" view = the piece row + its
parts, each with its PDF + audio, plus the full-score PDF and YouTube embed.

---

## Backend (`apps/server`)

Routes (all `/api/*`, JSON except uploads/downloads):

- **Auth**: `POST /auth/register` (requires valid invite token), `POST /auth/login`,
  `POST /auth/logout`, `GET /auth/me`.
- **Invites** (admin): `POST /invites`, `GET /invites`, `DELETE /invites/:id`.
- **Pieces**: `GET /pieces?q=&tag=&ensemble=` (search via FTS5), `GET /pieces/:id`,
  `POST /pieces`, `PATCH /pieces/:id`, `DELETE /pieces/:id`.
- **Parts**: `POST /pieces/:id/parts`, `PATCH /parts/:id`, `DELETE /parts/:id`.
- **Assets**: `POST /pieces/:id/assets` (multipart; fields for `kind` + optional
  `part_id`), `GET /assets/:id` (auth-checked stream w/ range support for audio
  seeking), `DELETE /assets/:id`.
- **Meta**: `GET /ensembles` (presets + default part labels for the UI).
- **Shares**: `POST /pieces/:id/share`, `GET /share/:token` (public; if
  password-protected, `POST /share/:token` with password → grants view).

Cross-cutting:
- **Middleware**: `requireAuth`, `requireAdmin`, session lookup from cookie.
- **Validation**: `zod` (or `valibot`) schemas per route; reject bad mime/size.
- **i18n**: API error/message codes returned as keys (or via `Accept-Language`),
  with pt-BR/en message catalogs, so responses are localizable.
- **Uploads**: accept PDF + common audio (mp3/m4a/wav/ogg) + optional MusicXML
  (`.mxl`). Enforce an *input* size cap (e.g. 50 MB) via config. Process on upload
  (see **Storage & media processing**): transcode audio → Opus, conditionally
  compress PDFs. Store under `/data/uploads/<piece_id>/<uuid>.<ext>`; record the
  *final* size/mime after processing.
- **Range requests**: `GET /assets/:id` must honor `Range` headers so audio
  scrubbing works and large PDFs stream.

---

## Frontend (`apps/web`)

- **Pages**: Login • Register (with invite token in URL) • Library (search +
  tag/ensemble filters, card grid) • Piece detail • Piece create/edit (choose
  ensemble → auto-filled part rows, each with PDF + audio upload) • Admin (invites
  + users) • Public Share view.
- **Piece detail** is the centerpiece: tabbed/section layout —
  *Full score* (PDF viewer) · *Parts* (one panel per part: PDF + rehearsal audio
  player) · *Full performance* (YouTube embed). The `PartPanel` component is
  ensemble-agnostic, so choir/piano/ensemble all reuse it.
- **State**: Pinia store for auth/session + a pieces store.
- **i18n**: `vue-i18n` with `locales/pt-BR.json` (default) + `locales/en.json`;
  a language switcher persists the choice (localStorage) and sets `Accept-Language`.
- **API client**: thin `fetch` wrapper in `src/api/` carrying the session cookie.
- **PDF**: `vue-pdf-embed`. **Audio**: native `<audio controls>`. **YouTube**:
  privacy-friendly `youtube-nocookie.com` iframe embed.

---

## Storage & media processing

Goal: **minimal disk use, no perceptible quality loss**. Processing runs
server-side on upload (`lib/storage.ts`); the runtime image carries `ffmpeg` +
`ghostscript`. Audio is the only significant storage consumer — PDFs and MusicXML
are comparatively tiny.

- **Audio** → transcode every upload to **Opus, 40 kbps mono VBR** (`.opus`,
  `-application audio`) and **discard the original**. Tracks are home-made mono
  voice recordings, so this is transparent for sung voice at ≈ 0.30 MB/min
  (a 4-min part ≈ ~1 MB; a full SATB piece ≈ ~5 MB). Opus is the smallest option
  and, as of mid-2026, plays natively everywhere including iOS/Safari ≥ 17.5;
  serve as `audio/ogg`. (HE-AAC/`.m4a` 48k mono is the only fallback worth keeping,
  and only if pre-iOS-17.5 devices must be supported.)
  ```
  ffmpeg -i input -ac 1 -c:a libopus -b:a 40k -application audio out.opus
  ```
- **PDF** (mixed born-digital + scanned) → run Ghostscript `/ebook` (150 DPI) on
  upload and **keep whichever file is smaller**, compressed or original.
  Born-digital exports keep their tiny vector original; scanned pages get the big
  reduction (≈ 5 MB → ~0.5–1 MB) while staying screen-sharp and print-readable.
  Never blindly recompress — it *bloats* vector PDFs.
  ```
  gs -sDEVICE=pdfwrite -dPDFSETTINGS=/ebook -dNOPAUSE -dBATCH -sOutputFile=out.pdf in.pdf
  ```
- **Symbolic notation** (optional, `assets.kind='musicxml'`) → store the `.mxl`
  (KB-sized) and render on demand with **Verovio** (see the notation milestone).
  One small file yields screen view, extracted parts, and playback — replacing
  larger PDFs/audio wherever the source exists.
- **Trade-off**: audio transcoding is lossy and irreversible (originals
  discarded) — the right call for rehearsal tracks; keep masters elsewhere if
  archival fidelity is ever needed. Store final `mime`/`size_bytes` post-processing;
  add an optional `original_size_bytes` column to log savings.

Net: a ~100-piece choir library lands well under 1 GB.

---

## Repository structure

```
partituras/
  package.json            # Bun workspaces: apps/*
  docker-compose.yml      # app + caddy
  Dockerfile              # multi-stage: build web, build server, runtime
  Caddyfile               # reverse proxy + auto HTTPS
  .env.example            # PORT, SESSION_SECRET, MAX_UPLOAD_MB, DATA_DIR, DOMAIN
  .gitignore              # node_modules, data/, *.local
  README.md               # dev setup, scripts, conventions
  docs/
    ARCHITECTURE.md       # data model, module boundaries, decisions
    USER_GUIDE.pt-BR.md   # end-user guide (pt-BR)
  apps/
    server/
      src/
        index.ts          # Hono app; serves /api + static web build
        db/{schema.ts,client.ts,migrate.ts}
        routes/{auth,invites,pieces,parts,assets,shares,meta}.ts
        middleware/auth.ts
        lib/{storage.ts,password.ts,search.ts,session.ts,ensembles.ts,i18n.ts}
        validators/*.ts
      test/                # Vitest: route integration + lib unit tests
      drizzle/             # generated migrations
    web/
      index.html
      vite.config.ts       # dev proxy /api -> server
      src/
        main.ts, router.ts
        i18n/index.ts, locales/{pt-BR,en}.json
        stores/{auth,pieces}.ts
        api/client.ts
        pages/*.vue
        components/{PdfViewer,PartPanel,AudioPlayer,PieceCard,YouTubeEmbed,LangSwitcher}.vue
      test/                # Vitest + @vue/test-utils component/store tests
  data/                    # gitignored volume: db.sqlite + uploads/
```

---

## Deployment (Docker on your server)

- **Multi-stage Dockerfile**: stage 1 `bun install` + `bun run build` (Vite →
  static assets); stage 2 builds/bundles the server; runtime image runs Bun,
  serving the API and the built `web/dist` from one port. Runtime image also
  installs **`ffmpeg`** + **`ghostscript`** for on-upload media processing.
- **docker-compose.yml**: `app` (mounts `./data` volume for SQLite + uploads,
  reads `.env`) + `caddy` (terminates TLS via your domain, proxies to `app`).
  If you have no domain yet, skip Caddy and expose the app port directly /
  behind a tunnel.
- **First-run bootstrap**: a `bun run seed` / startup check that creates the
  first **admin** user from env vars (so you can log in before any invites exist).
- **Backups**: nightly `cron` copying `data/db.sqlite` (use `VACUUM INTO`) +
  `data/uploads/`. Optional upgrade later: **Litestream** for continuous SQLite
  replication to object storage.

---

## Build order (suggested milestones)

Each milestone ships with **Vitest tests** and updated **docs** as part of "done".

1. **Scaffold**: workspaces, Hono "hello", Vite Vue app, dev proxy, Vitest config
   (server + web), vue-i18n with pt-BR default, README, Dockerfile skeleton.
2. **Auth + invites**: schema, sessions, register/login, first-admin bootstrap.
3. **Pieces + parts CRUD + library UI** with tags, ensemble presets, FTS5 search.
4. **Assets**: multipart upload, per-part PDFs + audio, streaming with Range;
   on-upload media processing (Opus transcode + conditional PDF compression).
5. **Piece detail UI**: PDF viewer, `PartPanel` (PDF + audio), YouTube embed.
6. **Share links** (public + optional password).
7. **Polish i18n** (en catalog, lang switcher), write `USER_GUIDE.pt-BR.md` +
   `ARCHITECTURE.md`.
8. **Dockerize + Caddy + backups**; deploy to the server.
9. **(Optional) Notation & playback** — Verovio integration: store MusicXML
   (`.mxl`) as a first-class asset, render **SVG in-browser** (reflowable,
   mobile-friendly), **auto-extract per-voice part PDFs** from a full score, and
   **per-part MIDI playback** (solo/mute, tempo, loop, with note highlighting) for
   pieces that lack recordings. PDF + uploaded audio remain the universal fallback.

---

## Verification

- **Automated**: `bun run test` runs Vitest across server + web (CI-friendly).
  Server route tests use an in-memory SQLite; web tests use happy-dom.
- **Local dev**: `bun install`; `bun run dev` (server) + Vite dev server; open the
  web app, register with a seeded invite, log in.
- **Choir flow (the core test)**: create a *choir* piece → parts auto-fill S/A/T/B
  → upload a full-score PDF, a PDF + audio per part, set a YouTube URL → open piece
  detail and confirm each part shows its PDF and audio plays/seeks, YouTube loads.
- **Expansion check**: create a *piano* piece → confirm presets give a single
  "Piano" part and the same UI/flow works unchanged (validates modularity).
- **i18n**: switch language pt-BR ↔ en and confirm UI strings update; confirm
  pt-BR is the default on first load.
- **Search**: create several pieces, search by title/composer and filter by tag —
  confirm FTS5 returns expected results.
- **Share**: generate a share link, open it in a logged-out browser/incognito,
  confirm view works and (if set) the password gate works.
- **Auth boundaries**: confirm `GET /assets/:id` and piece APIs reject
  unauthenticated requests; confirm non-admins can't hit invite/admin routes.
- **Deploy**: `docker compose up --build`; repeat the choir flow against the
  containerized app; restart containers and confirm data persists via the volume.

---

## Open choices (sensible defaults already picked; change if you prefer)

- **UI kit**: plan uses Tailwind + hand-rolled components. Could swap to PrimeVue
  / Naive UI for ready-made tables/dialogs if you want less CSS work.
- **Domain/HTTPS**: Caddy assumes you have a domain. Without one, deploy plain
  HTTP behind a Cloudflare Tunnel or Tailscale instead.
- **Validation lib**: `zod` (popular) vs `valibot` (smaller bundle) — minor.
