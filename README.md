# Partituras

Private, invite-only app for sharing choir/ensemble music scores — each piece is a full score plus individual **parts**, where every part can carry its own PDF and rehearsal audio, plus a YouTube link to the full performance. Built to expand from choir voices to any ensemble.

## Stack

- **Backend**: Bun + Hono + Drizzle ORM over SQLite (`bun:sqlite`), FTS5 search.
- **Frontend**: Vue 3 + Vite + TypeScript + Tailwind + Pinia + vue-i18n (pt-BR default).
- **Tests**: `bun:test` (server) + Vitest (web).

## Develop

```sh
bun install
cp .env.example .env        # then edit SESSION_SECRET / ADMIN_*
bun run db:migrate          # create the SQLite schema + FTS index
bun run dev:server          # API on :3000
bun run dev:web             # Vite dev server on :5173 (proxies /api)
```

## Scripts

- `bun run dev:server` / `bun run dev:web` — dev servers
- `bun run build` — build web + server
- `bun run test` — server (bun:test) then web (Vitest)
- `bun run db:generate` — generate Drizzle migration from schema
- `bun run db:migrate` — apply migrations + FTS5 setup
- `bun run seed` — create the first admin from env vars

## Deploy (Docker)

The runtime image bundles `ffmpeg` + `ghostscript` for media processing and
serves both the API and the built SPA on one port.

```sh
cp .env.example .env        # set SESSION_SECRET, ADMIN_*, and DOMAIN
docker compose up -d --build
```

- **With a domain**: set `DOMAIN` in `.env`; Caddy obtains HTTPS automatically and
  proxies to the app.
- **Without a domain**: comment out the `caddy` service in `docker-compose.yml`,
  add `ports: ["3000:3000"]` to `app`, and front it with a Cloudflare Tunnel /
  Tailscale. (Set `APP_ORIGIN` so share links use the right URL.)

Data (SQLite + uploads) lives in the `./data` volume. Migrations and the
first-admin bootstrap run automatically on startup.

### Backups

```sh
DATA_DIR=./data scripts/backup.sh        # snapshot db + uploads, keep last 14
# cron: 0 3 * * * cd /srv/partituras && DATA_DIR=./data scripts/backup.sh >> backup.log 2>&1
```

## Docs

- `docs/ARCHITECTURE.md` — data model, module boundaries, decisions
- `docs/USER_GUIDE.pt-BR.md` — guia do usuário final
- `PLAN.md` — full build plan (incl. optional M9: Verovio notation/playback)
