# Changelog

All notable changes to this project are recorded here. Format loosely follows
[Keep a Changelog](https://keepachangelog.com); versions follow
[SemVer](https://semver.org). Planned work lives in `ROADMAP.md`.

## [Unreleased]

### Added
- Tag combobox: arrow-key navigation, a visible "Create «tag»" row when nothing
  matches, and active-option highlighting.
- Instant client-side library search — the catalog loads once and filters in
  memory (diacritic-insensitive), replacing the per-keystroke server query.
- Accent colour picker (6 themes) in Settings → Appearance, persisted to
  localStorage and applied with no flash on load.

### Changed
- Warm **stone** neutral palette across the UI (was cool **slate**).
- Share page reduced to a minimal layout — no app header or language switcher.

## [0.1.0] — 2026-06-22

Baseline release. Earlier milestone history predates this changelog; this entry
summarizes the foundation (PLAN.md milestones 1–8).

### Added
- Invite-only authentication with cookie sessions and a first-admin bootstrap.
- Pieces built on a generic **parts/assets** model: full-score PDF, per-part PDF
  and rehearsal audio, plus a YouTube full-performance embed. Ensemble presets
  (choir / piano / ensemble / other) auto-fill parts.
- Library with tag and ensemble filters, backed by SQLite FTS5.
- Public share links with optional password and expiry.
- pt-BR / en internationalization (pt-BR default); light / dark / system theme.
- Admin area: invites and users; basic storage stats; full-DB export / import.
- On-upload media processing: audio transcoded to Opus (40 kbps mono),
  conditional Ghostscript PDF compression (keeps the smaller file).
- Docker Compose + Caddy deployment; the app server serves the built SPA and the
  API on one port.
