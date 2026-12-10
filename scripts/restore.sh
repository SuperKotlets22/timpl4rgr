#!/usr/bin/env bash
# =====================================================================
# Restore Script for SecOps Portal (PostgreSQL + Logs from .tar.gz)
# Usage: ./scripts/restore.sh /var/backups/secops/secops_backup_YYYY-MM-DD_HH-MM-SS.tar.gz
# =====================================================================
set -euo pipefail

ARCHIVE_PATH="${1:-}"
if [[ -z "$ARCHIVE_PATH" || ! -f "$ARCHIVE_PATH" ]]; then
  echo "Usage: $0 <path_to_backup.tar.gz>" >&2
  exit 1
fi

PG_DB="${POSTGRES_DB:-secops_db}"
PG_USER="${POSTGRES_USER:-secops_user}"
DOCKER_PG_CONTAINER="${DOCKER_PG_CONTAINER:-secops_postgres}"
LOGS_DIR="${LOGS_DIR:-/opt/secops/backend/logs}"

# Verify SHA-256 checksum if present
if [[ -f "${ARCHIVE_PATH}.sha256" ]]; then
  echo "[Restore] Verifying SHA-256 checksum..."
  sha256sum -c "${ARCHIVE_PATH}.sha256"
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

tar -xzf "$ARCHIVE_PATH" -C "$TMP_DIR"

SQL_FILE="$(find "$TMP_DIR" -maxdepth 1 -name 'database_*.sql' | head -n 1)"
if [[ -z "$SQL_FILE" ]]; then
  echo "[Restore] ERROR: SQL dump not found in archive." >&2
  exit 1
fi

if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -qx "$DOCKER_PG_CONTAINER"; then
  echo "[Restore] Restoring PostgreSQL into Docker container $DOCKER_PG_CONTAINER..."
  docker exec -i "$DOCKER_PG_CONTAINER" psql -U "$PG_USER" -d "$PG_DB" < "$SQL_FILE"
else
  echo "[Restore] Restoring PostgreSQL via local psql..."
  PGPASSWORD="${POSTGRES_PASSWORD:-}" psql -h "${PGHOST:-127.0.0.1}" -U "$PG_USER" -d "$PG_DB" < "$SQL_FILE"
fi

if [[ -d "${TMP_DIR}/logs" ]]; then
  mkdir -p "$LOGS_DIR"
  cp -a "${TMP_DIR}/logs/." "$LOGS_DIR/"
  echo "[Restore] Audit logs restored to $LOGS_DIR"
fi

echo "[Restore] Completed successfully."
