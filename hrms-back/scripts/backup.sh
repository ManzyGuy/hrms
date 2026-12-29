#!/usr/bin/env bash
# Backup the HRMS database and document storage (SDS NFR-AVL-004).
#
# Usage:
#   scripts/backup.sh [output-dir]
#   BACKUP_PASSPHRASE="secret" scripts/backup.sh [output-dir]
#
# Writes database.sql (or .enc), storage.tar.gz (or .enc) and SHA256SUMS to
# the output directory (default: backups/<UTC timestamp>).
# Run from anywhere; the script changes to the project root.
set -euo pipefail
cd "$(dirname "$0")/.."

STAMP="$(date -u +%Y%m%d-%H%M%S)"
OUT_DIR="${1:-backups/$STAMP}"
mkdir -p "$OUT_DIR"

echo "Backing up database to $OUT_DIR/database.sql ..."
docker compose exec -T db sh -c \
  'mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" --single-transaction --routines --triggers --events "$MARIADB_DATABASE"' \
  > "$OUT_DIR/database.sql"

echo "Archiving document storage to $OUT_DIR/storage.tar.gz ..."
if [ -d storage ] && [ -n "$(ls -A storage 2>/dev/null || true)" ]; then
  tar -czf "$OUT_DIR/storage.tar.gz" -C . storage
else
  mkdir -p storage
  tar -czf "$OUT_DIR/storage.tar.gz" -C . storage
fi

{
  echo "created_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "database=$(docker compose exec -T db sh -c 'echo "$MARIADB_DATABASE"' | tr -d '\r')"
  sha256sum "$OUT_DIR/database.sql" "$OUT_DIR/storage.tar.gz"
} > "$OUT_DIR/SHA256SUMS"

if [ -n "${BACKUP_PASSPHRASE:-}" ]; then
  echo "Encrypting backup files with AES-256 (openssl)..."
  for file in database.sql storage.tar.gz; do
    openssl enc -aes-256-cbc -pbkdf2 -salt \
      -pass env:BACKUP_PASSPHRASE \
      -in "$OUT_DIR/$file" -out "$OUT_DIR/$file.enc"
    rm -f "$OUT_DIR/$file"
  done
  echo "Encrypted: database.sql.enc, storage.tar.gz.enc (keep BACKUP_PASSPHRASE safe; it is not stored)."
fi

echo "Backup complete: $OUT_DIR"
echo "Copy this directory to a protected location off the server (NFR-AVL-004)."
