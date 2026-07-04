/** API domain types mirrored from the server (kept intentionally small). */

export type EnsembleType = "choir" | "piano" | "ensemble" | "other";

export type AssetKind = "pdf" | "audio" | "musicxml" | "other";

export interface Part {
  id: string;
  pieceId: string;
  label: string;
  /** Canonical voice name (resolved from aliases; equals `label` when none set). */
  canonical: string;
  sortOrder: number;
}

export interface Asset {
  id: string;
  pieceId: string;
  partId: string | null;
  kind: AssetKind;
  filename: string;
  mime: string;
  sizeBytes: number;
  originalSizeBytes: number | null;
  /** Set on PDFs auto-engraved from a MusicXML asset. */
  derivedFromAssetId: string | null;
  createdAt: string;
}

export interface Piece {
  id: string;
  title: string;
  composer: string | null;
  arranger: string | null;
  lyricist: string | null;
  language: string | null;
  ensembleType: EnsembleType;
  description: string | null;
  altTitles: string | null;
  lyrics: string | null;
  biblicalReference: string | null;
  youtubeUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PieceSummary extends Piece {
  tags: string[];
  partCount: number;
  /** Distinct canonical voices this piece has (for the library voice filter). */
  voices: string[];
  /** Distinct asset kinds this piece holds (for at-a-glance resource badges). */
  assetKinds: AssetKind[];
}

export interface PieceDetail extends Piece {
  parts: Part[];
  tags: string[];
  assets: Asset[];
}

export interface EnsemblePreset {
  type: EnsembleType;
  labelKey: string;
  defaultParts: string[];
}

export interface LanguageOption {
  code: string;
  /** i18n key resolved client-side, e.g. "language.pt-BR". */
  labelKey: string;
}

export interface TagCount {
  name: string;
  count: number;
}

export interface BibleBook {
  abbr: string;
  name: string;
}

export interface YoutubeMeta {
  title: string | null;
  author: string | null;
  thumbnail: string | null;
}

export interface Suggestions {
  composers: string[];
  arrangers: string[];
}

export type ShareTargetType = "piece" | "playlist";

export interface ShareLink {
  id: string;
  targetType: ShareTargetType;
  targetId: string;
  token: string;
  hasPassword: boolean;
  expiresAt: string | null;
  createdAt: string;
  url: string;
}

export interface ShareViewResponse {
  requiresPassword: boolean;
  targetType?: ShareTargetType;
  piece?: PieceDetail;
  playlist?: PlaylistDetail;
}

export interface Playlist {
  id: string;
  title: string;
  description: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlaylistSummary extends Playlist {
  pieceCount: number;
  /** Only present when the list was fetched with a `forPieceId`. */
  containsPiece?: boolean;
}

/** A playlist's pieces in order; each carries its `itemId` (the join row). */
export interface PlaylistDetail extends Playlist {
  pieces: (PieceDetail & { itemId: string })[];
}

export interface PlaylistInput {
  title: string;
  description?: string;
}

export interface Invite {
  id: string;
  token: string;
  email: string | null;
  role: "admin" | "member";
  expiresAt: string | null;
  usedAt: string | null;
  createdAt: string;
  link: string;
}

export interface PieceInput {
  title: string;
  composer?: string;
  arranger?: string;
  lyricist?: string;
  language?: string;
  ensembleType: EnsembleType;
  description?: string;
  altTitles?: string;
  lyrics?: string;
  biblicalReference?: string;
  youtubeUrl?: string;
  tags?: string[];
  parts?: { label: string; sortOrder?: number }[];
}
