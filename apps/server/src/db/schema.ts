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
    language: text("language"),
    ensembleType: text("ensemble_type", {
      enum: ["choir", "piano", "ensemble", "other"],
    })
      .notNull()
      .default("choir"),
    description: text("description"),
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

export const assets = sqliteTable(
  "assets",
  {
    id: uuid(),
    pieceId: text("piece_id").notNull().references(() => pieces.id, { onDelete: "cascade" }),
    /** null = piece-level asset (e.g. full score); set = belongs to a part. */
    partId: text("part_id").references(() => parts.id, { onDelete: "cascade" }),
    kind: text("kind", {
      enum: ["full_score_pdf", "part_pdf", "part_audio", "musicxml", "other"],
    }).notNull(),
    filename: text("filename").notNull(),
    storagePath: text("storage_path").notNull(),
    mime: text("mime").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    /** Pre-processing size, kept only to report how much transcoding saved. */
    originalSizeBytes: integer("original_size_bytes"),
    createdAt: createdAt(),
  },
  (t) => [index("assets_piece_idx").on(t.pieceId), index("assets_part_idx").on(t.partId)],
);

export const shareLinks = sqliteTable("share_links", {
  id: uuid(),
  pieceId: text("piece_id").notNull().references(() => pieces.id, { onDelete: "cascade" }),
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
export type Asset = typeof assets.$inferSelect;
export type ShareLink = typeof shareLinks.$inferSelect;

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
  title, composer, arranger, description, tags_text,
  tokenize = 'unicode61 remove_diacritics 2'
);
`;
