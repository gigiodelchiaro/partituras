/**
 * Centralised, typed access to environment configuration.
 *
 * All env reads happen here so the rest of the codebase depends on a single,
 * validated config object instead of scattered `process.env` lookups.
 */
import { join, isAbsolute, dirname } from "node:path";
import { existsSync, readFileSync } from "node:fs";

/**
 * Load the monorepo-root `.env` regardless of the process cwd, so a single root
 * `.env` works whether the server is started from the root, from `apps/server`,
 * or via `bun run --filter`. Variables already present in the environment (e.g.
 * injected by Docker/Compose) always take precedence.
 */
function loadRootEnv(): void {
  let dir = import.meta.dir;
  for (let i = 0; i < 6; i++) {
    const pkg = join(dir, "package.json");
    if (existsSync(pkg)) {
      try {
        const j = JSON.parse(readFileSync(pkg, "utf8"));
        if (j.workspaces) {
          const envPath = join(dir, ".env");
          if (existsSync(envPath)) {
            for (const line of readFileSync(envPath, "utf8").split("\n")) {
              const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
              if (m && m[1] && process.env[m[1]] === undefined) {
                process.env[m[1]] = m[2]!.replace(/^["']|["']$/g, "");
              }
            }
          }
          return;
        }
      } catch {
        /* ignore malformed package.json */
      }
    }
    dir = dirname(dir);
  }
}
loadRootEnv();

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
