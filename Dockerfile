# syntax=docker/dockerfile:1

# ---- Stage 1: build the web SPA + install deps ----
FROM oven/bun:1.3 AS builder
WORKDIR /app

# Install dependencies (cached on lockfile changes).
COPY package.json bun.lock ./
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
RUN bun install --frozen-lockfile

# Build the Vue app to static assets.
COPY . .
RUN bun run --cwd apps/web build

# ---- Stage 2: runtime ----
FROM oven/bun:1.3 AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV DATA_DIR=/data

# Media processing tools: audio transcode (ffmpeg); score-PDF optimiser —
# ghostscript (grayscale), poppler-utils (pdffonts/pdftoppm), imagemagick
# (threshold), libtiff-tools (tiff2pdf, CCITT G4 → PDF).
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
       ffmpeg ghostscript poppler-utils imagemagick libtiff-tools \
  && rm -rf /var/lib/apt/lists/*

# App: deps, server source, built SPA, migrations.
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/apps/server ./apps/server
COPY --from=builder /app/apps/web/dist ./apps/web/dist

VOLUME ["/data"]
EXPOSE 3000

# Migrations + first-admin bootstrap run on startup (see index.ts).
CMD ["bun", "run", "--cwd", "apps/server", "start"]
