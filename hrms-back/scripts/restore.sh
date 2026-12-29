#!/usr/bin/env bash
# Restore the HRMS database and document storage from a backup made by
# scripts/backup.sh (SDS NFR-AVL-005: test a full restore before go-live and
# every quarter).
#
# Usage:
#   scripts/restore.sh <backup-dir> [target-db] [storage-dir]
#
#   backup-dir   Directory with database.sql[.enc] and storage.tar.gz[.enc]
#   target-db    Database to restore into. Default: DB_NAME from .env.
#                Use a scratch name (e.g. kfc_hrms_restore_check) to TEST a
#                restore without touching live data.
#   storage-dir  Folder to extract storage into. Default: ./storage (in place).
#                Use a scratch folder to TEST extraction safely.
#
# Set BACKUP_PASSPHRASE when the backup files are encrypted.
# The target database is dropped and recreated.
set -euo pipefail
cd "$(dirname "$0")/.."

BACKUP_DIR="${1:?Usage: scripts/restore.sh <backup-dir> [target-db] [storage-dir]}"

if [ -n "${2:-}" ]; then
  TARGET_DB="$2"
else
  TARGET_DB="$(grep -E '^DB_NAME=' .env | head -1 | cut -d= -f2- | tr -d '\r"')"
  TARGET_DB="${TARGET_DB:-kfc_hrms}"
fi
STORAGE_DIR="${3:-storage}"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

DB_FILE="$BACKUP_DIR/database.sql"
STORAGE_FILE="$BACKUP_DIR/storage.tar.gz"

if [ -f "$DB_FILE.enc" ]; then
  : "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE must be set for an encrypted backup}"
  openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_PASSPHRASE \
    -in "$DB_FILE.enc" -out "$WORK_DIR/database.sql"
  DB_FILE="$WORK_DIR/database.sql"
fi
if [ -f "$STORAGE_FILE.enc" ]; then
  : "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE must be set for an encrypted backup}"
  openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_PASSPHRASE \
    -in "$STORAGE_FILE.enc" -out "$WORK_DIR/storage.tar.gz"
  STORAGE_FILE="$WORK_DIR/storage.tar.gz"
fi

if [ ! -f "$DB_FILE" ]; then
  echo "ERROR: $BACKUP_DIR has no database.sql or database.sql.enc" >&2
  exit 1
fi

echo "Restoring database backup into '$TARGET_DB' (existing data in that database is replaced) ..."
docker compose exec -T db sh -c \
  'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -e "DROP DATABASE IF EXISTS \`$1\`; CREATE DATABASE \`$1\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"' \
  sh "$TARGET_DB"
docker compose exec -T db sh -c \
  'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" "$1"' sh "$TARGET_DB" < "$DB_FILE"

echo "Restored table count:"
docker compose exec -T db sh -c \
  'mariadb -N -uroot -p"$MARIADB_ROOT_PASSWORD" -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = \"$1\";"' \
  sh "$TARGET_DB" | tr -d '\r'

if [ -f "$STORAGE_FILE" ]; then
  echo "Extracting storage archive into '$STORAGE_DIR' ..."
  mkdir -p "$STORAGE_DIR"
  if [ "$STORAGE_DIR" = "storage" ]; then
    tar -xzf "$STORAGE_FILE" -C .
  else
    tar -xzf "$STORAGE_FILE" -C "$STORAGE_DIR"
  fi
fi

echo "Restore complete: database '$TARGET_DB', storage '$STORAGE_DIR'."
