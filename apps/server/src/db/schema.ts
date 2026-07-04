/**
 * Drizzle schema for Partituras.
 *
 * The design is deliberately ensemble-agnostic: a piece has many generic
 * `parts` (choir voices today, instruments tomorrow) and each part owns its
 * files through the polymorphic `assets` table. Adding a new ensemble is a
 * config change (see `lib/ensembles.ts`), never a schema change.
 */
import { sqliteTable, text, integer, primaryKey, index } from "drizzle-orm/sqlite-core";

const uuid = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date());

export const users = sqliteTable("users", {
  id: uuid(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["admin", "member"] }).notNull().default("member"),
  createdAt: createdAt(),
});

export const invites = sqliteTable("invites", {
  id: uuid(),
  token: text("token").notNull().unique(),
  email: text("email"),
  role: text("role", { enum: ["admin", "member"] }).notNull().default("member"),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  usedAt: integer("used_at", { mode: "timestamp_ms" }),
  createdAt: createdAt(),
});

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: createdAt(),
});

export const pieces = sqliteTable(
  "pieces",
  {
    id: uuid(),
    title: text("title").notNull(),
    composer: text("composer"),
    arranger: text("arranger"),
    lyricist: text("lyricist"),
    language: text("language"),
    ensembleType: text("ensemble_type", {
      enum: ["choir", "piano", "ensemble", "other"],
    })
      .notNull()
      .default("choir"),
    description: text("description"),
    lyrics: text("lyrics"),
    biblicalReference: text("biblical_reference"),
    /** Alternative titles a piece is also known by, one per line (for search + display). */
    altTitles: text("alt_titles"),
    youtubeUrl: text("youtube_url"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index("pieces_created_at_idx").on(t.createdAt)],
);

export const tags = sqliteTable("tags", {
  id: uuid(),
  name: text("name").notNull().unique(),
});

export const pieceTags = sqliteTable(
  "piece_tags",
  {
    pieceId: text("piece_id").notNull().references(() => pieces.id, { onDelete: "cascade" }),
    tagId: text("tag_id").notNull().references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.pieceId, t.tagId] })],
);

export const parts = sqliteTable(
  "parts",
  {
    id: uuid(),
    pieceId: text("piece_id").notNull().references(() => pieces.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("parts_piece_idx").on(t.pieceId)],
);

/**
 * Global part-name aliases: a normalised `alias` (lower-cased label) maps to a
 * canonical voice name, so "Contralto" and "Alto" categorise as one across the
 * library. A label with no alias row is its own canonical. Admin-managed.
 */
export const partAliases = sqliteTable("part_aliases", {
  alias: text("alias").primaryKey(),
  canonical: text("canonical").notNull(),
});

export const assets = sqliteTable(
  "assets",
  {
    id: uuid(),
    pieceId: text("piece_id").notNull().references(() => pieces.id, { onDelete: "cascade" }),
    /** null = piece-level asset (the full score / unassigned); set = belongs to a part. */
    partId: text("part_id").references(() => parts.id, { onDelete: "cascade" }),
    // File type only; the part-vs-piece role is carried by partId above.
    kind: text("kind", {
      enum: ["pdf", "audio", "musicxml", "other"],
    }).notNull(),
    filename: text("filename").notNull(),
    storagePath: text("storage_path").notNull(),
    mime: text("mime").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    /** Pre-processing size, kept only to report how much transcoding saved. */
    originalSizeBytes: integer("original_size_bytes"),
    /** Set on PDFs auto-engraved from a MusicXML asset; lets us regenerate cleanly. */
    derivedFromAssetId: text("derived_from_asset_id"),
    createdAt: createdAt(),
  },
  (t) => [index("assets_piece_idx").on(t.pieceId), index("assets_part_idx").on(t.partId)],
);

export const playlists = sqliteTable(
  "playlists",
  {
    id: uuid(),
    title: text("title").notNull(),
    description: text("description"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index("playlists_created_at_idx").on(t.createdAt)],
);

export const playlistItems = sqliteTable(
  "playlist_items",
  {
    id: uuid(),
    playlistId: text("playlist_id").notNull().references(() => playlists.id, { onDelete: "cascade" }),
    pieceId: text("piece_id").notNull().references(() => pieces.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("playlist_items_playlist_idx").on(t.playlistId)],
);

/**
 * Polymorphic share links: a `(target_type, target_id)` pair points at either a
 * piece or a playlist. There's no FK on `target_id` (it can reference two tables),
 * so the owning routes delete a target's shares explicitly on delete.
 */
export const shareLinks = sqliteTable("share_links", {
  id: uuid(),
  targetType: text("target_type", { enum: ["piece", "playlist"] }).notNull(),
  targetId: text("target_id").notNull(),
  token: text("token").notNull().unique(),
  passwordHash: text("password_hash"),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export type User = typeof users.$inferSelect;
export type Invite = typeof invites.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Piece = typeof pieces.$inferSelect;
export type Tag = typeof tags.$inferSelect;
export type Part = typeof parts.$inferSelect;
export type PartAlias = typeof partAliases.$inferSelect;
export type Asset = typeof assets.$inferSelect;
export type Playlist = typeof playlists.$inferSelect;
export type PlaylistItem = typeof playlistItems.$inferSelect;
export type ShareLink = typeof shareLinks.$inferSelect;
export type ShareTargetType = ShareLink["targetType"];

export type Role = User["role"];
export type EnsembleType = Piece["ensembleType"];
export type AssetKind = Asset["kind"];

/**
 * Raw SQL for the FTS5 search index. Drizzle doesn't model virtual tables, so
 * this is applied by `migrate.ts` after the table migrations.
 *
 * The index is kept in sync from the application layer (`lib/search.ts`) rather
 * than via triggers — this gives us full control over `tags_text`, which is an
 * aggregate of a piece's tag names that no single-row trigger could build.
 * `piece_id` is stored UNINDEXED so a MATCH can map hits back to a piece.
 */
export const FTS_SQL = `
CREATE VIRTUAL TABLE IF NOT EXISTS pieces_fts USING fts5(
  piece_id UNINDEXED,
  title, composer, arranger, lyricist, description, lyrics, biblical_reference, tags_text,
  tokenize = 'unicode61 remove_diacritics 2'
);
`;
