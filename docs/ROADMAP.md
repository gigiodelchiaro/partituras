# Roadmap

Features planned but **not yet built**. The original build plan (`PLAN.md`)
milestones 1–8 are done; milestone 9 (notation/playback) is not. This file tracks
what's next so we can pick the execution order before writing any code.

**Status (2026-06-22)**
- ✅ **#1 Lyricist** — shipped (column, FTS, validators, form/detail/share, client search, i18n).
- ✅ **#2 Storage monitoring** — shipped; by-kind + largest-pieces breakdowns added and
  export/import moved from Settings → Admin.
- ✅ **#3 Playlists + sharing** — shipped; `share_links` now polymorphic
  (`target_type`/`target_id`), playlist CRUD + ordered items + up/down reorder, and a
  public playlist share reusing the share view.
- ✅ **#4 Notation (Verovio)** — done. Interactive `NotationPlayer` (view full score or one
  voice, synthetic WebAudio playback with per-voice solo/mute + tempo, live note highlighting
  via the Verovio timemap) on the piece + share pages. Server-side, a MusicXML upload
  auto-engraves a full-score PDF + one PDF per voice (Verovio→svg-to-pdfkit, pure JS), stored
  as `pdf` assets attached to parts. Skipped: sampled soundfont (synthetic tones cover
  rehearsal; swap in later without changing the mixer).
- 🟡 **#5 Search revamp** — **client-side parser shipped**: field-scoped terms
  (`composer:`, `letrista:`, `tag:`, `lyrics:`, …), quoted phrases, and `-` negation, all
  in-memory/instant. **Deferred:** fuzzy/typo tolerance (Fuse.js), AND/OR/grouping,
  server-side lyrics snippets, and saved searches.

The sections below are the original plan, kept for the deferred parts' rationale.

**Locked decisions (2026-06-22)**
- **Order:** Lyricist → Storage → Playlists → Verovio → Search revamp (the
  recommended order below). The search revamp is deliberately last so it can index
  every searchable surface the earlier features add.
- **Lyricist field label:** "Letrista" (pt-BR) / "Lyricist" (en); column/key `lyricist`.
- **Playlist sharing:** generalize the `share_links` table to polymorphic
  (`target_type ∈ {piece, playlist}` + `target_id`), option (a).
- **Notation library:** **Verovio** (over OSMD / alphaTab) — see #4 for rationale
  and caveats (lazy-load WASM, server-side part extraction, bring-your-own
  soundfont player).

---

## Recommended execution order

Ordered by a mix of effort, risk, and dependencies (smallest/safest first,
biggest/most-uncertain last). Rationale per item below.

| Order | Feature | Effort | Risk | Depends on |
| --- | --- | --- | --- | --- |
| 1 | **Lyricist / poet field** | S | low | — |
| 2 | **Storage monitoring + move export/import to Admin** | M | low | — |
| 3 | **Playlists + playlist sharing** | L | medium | a share-table design decision (see below) |
| 4 | **Notation & playback (Verovio)** — optional | XL | high | — |
| 5 | **Search revamp (robust searching)** — last | XL | medium | builds on #1, #3 (and ideally #4) |

**Why this order**

- **#1 first** — it's a single nullable column plus form/detail/share/i18n wiring
  and one FTS field. Smallest surface, ships momentum, and re-walks the
  "add-a-piece-field" path end-to-end before the bigger items.
- **#2 next** — fully independent, increasingly useful as the library grows, and
  it tidies the Admin page (moving export/import there) without blocking anything.
- **#3 after** — the largest new surface (new table + CRUD + UI + share flow). It's
  worth doing *after* #2 so the Admin/library areas are settled, and it needs one
  upfront design call (generalize the shares table — see its section) before code.
- **#4** — optional, highest uncertainty (Verovio rendering, part extraction,
  MIDI playback). PDF + uploaded audio already cover the need, so this is a
  nice-to-have, not a blocker.
- **#5 genuinely last** — a search revamp should index everything that exists, so
  it's most valuable once the lyricist field (#1), playlists (#3), and ideally
  notation (#4) are in. Doing it earlier means rebuilding the index/UI as each new
  searchable surface lands.

Independent items (#1, #2) could also be parallelized if desired; #3, #4, #5 are
best done solo.

---

## 1. Lyricist / poet field

A piece's **music composer** (`composer`) and **arranger** (`arranger`) already
exist; the **author of the lyrics/text** (poet/lyricist) does not. Add it as a
distinct, optional field.

**Scope / touch points**
- `apps/server/src/db/schema.ts` — add `lyricist text` to `pieces` (+ Drizzle
  migration).
- `apps/server/src/validators/pieces.ts` — add to create/update schemas.
- `apps/server/src/lib/search.ts` — fold `lyricist` into the FTS index
  (`pieces_fts` + `syncPieceFts`).
- `apps/web/src/types.ts` — add to `Piece` / `PieceSummary`.
- `apps/web/src/lib/pieceSearch.ts` — add to the client-side search haystack.
- `PieceEditView.vue` (form input), `PieceDetailView.vue` (display),
  `ShareView.vue` (display), i18n `piece.lyricist` (pt-BR + en).
- Tests: extend piece create/update server tests; add a search-by-lyricist case.

**Label (locked):** "Letrista" (pt-BR) / "Lyricist" (en); column/key `lyricist`.
Distinct from `composer` (music) and `arranger`.

---

## 2. Storage monitoring + management (Admin)

Today there's a minimal `GET /admin/storage` returning `dbBytes`, `uploadsBytes`,
`pieceCount`, `assetCount`, surfaced in **Settings**. Expand it into real
monitoring and move the maintenance tools to **Admin**.

**Scope / touch points**
- **Backend** `apps/server/src/lib/backup.ts` / `routes/admin.ts` — extend
  `storageStats` to break down usage:
  - **by asset kind** (full_score_pdf / part_pdf / part_audio / musicxml / other):
    count + total bytes (sum `assets.size_bytes`).
  - **by score (piece)**: per-piece total bytes, to list the largest pieces.
  - keep DB size + total uploads size.
  - (optional) detect **orphaned files** on disk with no `assets` row, and/or
    asset rows whose file is missing — report, and maybe a cleanup action.
- **Frontend** — new "Storage" section in `AdminView.vue`: summary cards, a
  by-kind breakdown (bar or table), and a "largest pieces" table. **Move** the
  DB **export/import** UI out of `SettingsView.vue` into `AdminView.vue`
  (`exportUrl`, `importDatabase` already exist).
- i18n for the new admin strings; tests for the expanded stats endpoint.

**Notes** — `size_bytes` is already stored per asset post-processing, so the
breakdowns are cheap SQL aggregates (no disk walk needed for the common case). A
disk walk is only needed for orphan detection.

---

## 3. Playlists + playlist sharing

Let a user group pieces into an **ordered collection** (e.g. a Mass, a concert
program, a rehearsal set) and **share** it via a public link, mirroring how single
pieces are shared.

**Scope / touch points**
- **Schema** — new tables:
  - `playlists (id, title, description?, created_by, created_at, updated_at)`
  - `playlist_items (id, playlist_id, piece_id, sort_order)` — ordered join.
- **Backend** — `routes/playlists.ts`: CRUD + reorder; add-to/remove-from. A
  playlist detail returns its pieces (summaries) in order.
- **Sharing** — public share of a playlist (optional password + expiry), reusing
  the piece-share view pattern. **Decision (locked):** generalize `share_links`
  to be polymorphic — `target_type ∈ {piece, playlist}` + `target_id` — option
  (a). This needs a one-time migration of the existing `share_links` rows
  (backfill `target_type='piece'`, `target_id = piece_id`) and updating the
  share routes/queries to key off `(target_type, target_id)`.
- **Frontend** — playlist list + detail pages; an "add to playlist" affordance on
  pieces; drag-or-buttons reordering; a public `PlaylistShareView` (read-only,
  minimal chrome like the current share page). Routes + i18n + tests.

**Notes** — the public playlist view should reuse `ShareView`'s minimal layout
and the per-piece share-asset URL signing so playlist viewers can open each
piece's PDFs/audio without an account.

---

## 4. Notation & playback — Verovio (optional, from PLAN milestone 9)

Currently a MusicXML (`.mxl`) asset can be uploaded and stored, but it's only
shown as a filename (`PieceDetailView.vue`). The planned milestone 9 — render it —
is not built.

**Library (locked):** **Verovio** (RISM). Chosen over OpenSheetMusicDisplay and
alphaTab because it gives the best engraving, free first-class MIDI+timemap
highlighting (OSMD's playback is sponsor-gated), and — the decider — it runs
**server-side** (Node/Bun WASM or Python toolkit), so part extraction can happen
at upload rather than in the browser.

**Scope (large, do last)**
- Render `.mxl` to **reflowable SVG in-browser** with Verovio (`renderToSVG`).
  **Lazy-load** the viewer — the WASM bundle is ~2–3 MB and must never touch the
  library/share pages.
- **Auto-extract per-voice part PDFs** from a full score — prefer doing this
  **server-side** in `apps/server` at upload (Verovio toolkit on Bun/Node),
  storing the results as `part_pdf` assets, rather than extracting in-browser.
- **Per-part MIDI playback** (solo/mute, tempo, loop, note highlighting) for
  pieces lacking recordings, via `renderToMIDI()` + the timemap
  (`getElementsAtTime()`). Verovio outputs MIDI **data, not sound** — pair it with
  a soundfont MIDI player (e.g. `html-midi-player`/SpessaSynth/Tone.js) + a small
  soundfont.
- PDF + uploaded audio remain the universal fallback.

**Notes** — highest uncertainty (Verovio WASM size, mobile performance,
extraction quality, soundfont choice). Treat as a separate track; not a dependency
for 1–3. Revisit only if priorities flip to built-in audio over engraving
(→ alphaTab) or a more TS-native integration with paid playback (→ OSMD sponsor).

---

## 5. Search revamp — robust searching (last)

Replace the current two-tier search (server FTS5 + the simple client-side
diacritic-insensitive AND-prefix filter in `lib/pieceSearch.ts`) with a richer,
unified search. Deliberately **last**, so it indexes every surface the earlier
features add (lyricist, playlists, notation).

**Candidate features** (pick the subset worth the complexity when we get here)
- **Field-scoped queries** — `composer:frisina`, `letrista:"…"`, `tag:natal`,
  `ensemble:choir`, `lyrics:aleluia`, with bare terms searching everything.
- **Operators** — quoted phrases, `AND`/`OR`/`NOT` (or `-term`), grouping.
- **Fuzzy / typo tolerance** — Fuse.js (already noted as the upgrade path in
  `pieceSearch.ts`) or FTS5 `spellfix`/trigram, so "shubert" finds "Schubert".
- **Faceted filters** — multi-tag with AND/OR, ensemble, has-audio / has-PDF /
  has-MusicXML, part-count, date ranges; combinable with the text query.
- **Lyrics search with snippets** — match inside lyrics and show a highlighted
  excerpt (FTS5 `snippet()` / `highlight()`), not just title/composer.
- **Search across playlists** (#3) and **notation content** (#4) once those exist.
- **Result ranking + match highlighting** in the library cards.
- **Saved searches** (optional) — persist a query/filter set.

**Design decision up front (when starting #5)** — where the smarts live:
- **(a) server-side** — extend FTS5 (custom MATCH builder, snippet/highlight,
  facet aggregates). Scales to any catalog size; loses the current instant
  no-network feel for the text box.
- **(b) client-side** — load the catalog once (as today) and do scoping/fuzzy/
  facets in memory (Fuse.js + custom parser). Keeps it instant; bounded by catalog
  size and ships more JS.
- **(c) hybrid** — instant in-memory for the common case, fall back to a server
  query for heavy/lyrics-snippet searches.

This **supersedes the "search stays client-side" note** in
`memory/partituras-library-ux.md` — revisit that tradeoff here. Catalog size at
the time should drive the choice.

**Scope / touch points** — a query parser (shared lib), `lib/search.ts`
(server FTS) and/or `lib/pieceSearch.ts` (client) per the chosen strategy, the
`LibraryView.vue` search/filter UI, new i18n strings, and parser + ranking tests.

---

## Backlog — ideas (unscheduled)

Raw ideas captured 2026-06-25, mostly MusicXML/notation-adjacent. Not yet sized
or ordered; pull into the numbered plan above when prioritized.

- **Auto-extract lyrics from XML** — on MusicXML upload, read the `<lyric>` /
  `<text>` elements and pre-fill the piece's lyrics field (per-verse if present).
  Builds on #4 (Verovio already parses the file server-side at upload).
- **Extract metadata from XML** — pull `<work-title>`, `<creator type="composer">`,
  `<creator type="lyricist">`, etc. from MusicXML `<identification>` and pre-fill
  the piece form (composer / arranger / lyricist / title) on upload.
- **Audiveris** — OMR: convert scanned PDFs/images of sheet music into MusicXML
  via Audiveris (Java), so paper-only scores become notation/playback-capable.
  Heavy external dependency (JVM) — likely an offline/batch tool, not in-request.
- **Salmodia (psalmody)** — liturgical psalm-tone support: a psalm-tone template +
  pointed text so responsorial psalms can be rendered/sung. Scope unclear — needs
  a concrete spec before sizing (which tones, text-pointing format, output).

---

## Deferred / infra (not feature work)

- **Automated backups** — `PLAN.md` mentions nightly `cron` (`VACUUM INTO`) +
  uploads copy, optionally Litestream. Manual export/import exists; scheduled
  backups do not. Low urgency for a single-user/home-server setup.
