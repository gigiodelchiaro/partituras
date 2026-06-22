/** API domain types mirrored from the server (kept intentionally small). */

export type EnsembleType = "choir" | "piano" | "ensemble" | "other";

export type AssetKind = "full_score_pdf" | "part_pdf" | "part_audio" | "musicxml" | "other";

export interface Part {
  id: string;
  pieceId: string;
  label: string;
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
  createdAt: string;
}

export interface Piece {
  id: string;
  title: string;
  composer: string | null;
  arranger: string | null;
  language: string | null;
  ensembleType: EnsembleType;
  description: string | null;
  youtubeUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PieceSummary extends Piece {
  tags: string[];
  partCount: number;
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

export interface ShareLink {
  id: string;
  pieceId: string;
  token: string;
  hasPassword: boolean;
  expiresAt: string | null;
  createdAt: string;
  url: string;
}

export interface ShareViewResponse {
  requiresPassword: boolean;
  piece?: PieceDetail;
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
  language?: string;
  ensembleType: EnsembleType;
  description?: string;
  youtubeUrl?: string;
  tags?: string[];
  parts?: { label: string; sortOrder?: number }[];
}
