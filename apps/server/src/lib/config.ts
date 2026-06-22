/**
 * Centralised, typed access to environment configuration.
 *
 * All env reads happen here so the rest of the codebase depends on a single,
 * validated config object instead of scattered `process.env` lookups.
 */
import { join, isAbsolute } from "node:path";

function str(key: string, fallback?: string): string {
  const v = process.env[key];
  if (v === undefined || v === "") {
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing required env var: ${key}`);
  }
  return v;
}

function int(key: string, fallback: number): number {
  const v = process.env[key];
  if (v === undefined || v === "") return fallback;
  const n = Number.parseInt(v, 10);
  if (Number.isNaN(n)) throw new Error(`Env var ${key} must be an integer`);
  return n;
}

const dataDirRaw = str("DATA_DIR", "./data");
const dataDir = isAbsolute(dataDirRaw) ? dataDirRaw : join(process.cwd(), dataDirRaw);

export const config = {
  port: int("PORT", 3000),
  nodeEnv: str("NODE_ENV", "development"),
  isProd: str("NODE_ENV", "development") === "production",
  sessionSecret: str("SESSION_SECRET", "dev-insecure-secret-change-me"),

  dataDir,
  dbPath: join(dataDir, "db.sqlite"),
  uploadsDir: join(dataDir, "uploads"),

  appOrigin: str("APP_ORIGIN", "http://localhost:3000"),

  maxUploadBytes: int("MAX_UPLOAD_MB", 50) * 1024 * 1024,
  audioBitrateKbps: int("AUDIO_BITRATE_KBPS", 40),

  admin: {
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
    name: process.env.ADMIN_NAME ?? "Admin",
  },
} as const;

export type Config = typeof config;
