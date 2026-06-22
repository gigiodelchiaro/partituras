#!/usr/bin/env bash
#
# Nightly backup: a consistent SQLite snapshot (VACUUM INTO works safely while the
# app is running) plus the uploads tree. Keeps the most recent 14 of each.
#
# Usage:   DATA_DIR=./data BACKUP_DIR=./backups scripts/backup.sh
# Cron:    0 3 * * *  cd /srv/partituras && DATA_DIR=./data scripts/backup.sh >> backup.log 2>&1
#
# Requires `sqlite3` on the host. Alternatively run it inside the container:
#   docker compose exec -T app sh -lc 'sqlite3 /data/db.sqlite ".backup /data/db.bak"'
set -euo pipefail

DATA_DIR="${DATA_DIR:-./data}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP="${KEEP:-14}"
TS="$(date +%Y%m%d-%H%M%S)"

mkdir -p "$BACKUP_DIR"

if [ ! -f "$DATA_DIR/db.sqlite" ]; then
  echo "No database at $DATA_DIR/db.sqlite" >&2
  exit 1
fi

# Consistent DB snapshot.
sqlite3 "$DATA_DIR/db.sqlite" "VACUUM INTO '$BACKUP_DIR/db-$TS.sqlite'"

# Uploads (skip if none yet).
if [ -d "$DATA_DIR/uploads" ]; then
  tar czf "$BACKUP_DIR/uploads-$TS.tar.gz" -C "$DATA_DIR" uploads
fi

# Retention.
ls -1t "$BACKUP_DIR"/db-*.sqlite 2>/dev/null | tail -n "+$((KEEP + 1))" | xargs -r rm -f
ls -1t "$BACKUP_DIR"/uploads-*.tar.gz 2>/dev/null | tail -n "+$((KEEP + 1))" | xargs -r rm -f

echo "Backup complete: $BACKUP_DIR/db-$TS.sqlite"
