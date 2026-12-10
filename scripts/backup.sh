#!/usr/bin/env bash
# =====================================================================
# Automated Backup Script for SecOps Portal (PostgreSQL + Audit Logs)
# Supports both native PostgreSQL (pg_dump) and Docker (secops_postgres)
# Recommended cron (daily at 03:00):
#   0 3 * * * /opt/secops/scripts/backup.sh >> /var/log/secops-backup.log 2>&1
# =====================================================================
set -euo pipefail

BACKUP_ROOT="${BACKUP_ROOT:-/var/backups/secops}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
LOGS_DIR="${LOGS_DIR:-/opt/secops/backend/logs}"
PG_DB="${POSTGRES_DB:-secops_db}"
PG_USER="${POSTGRES_USER:-secops_user}"
DOCKER_PG_CONTAINER="${DOCKER_PG_CONTAINER:-secops_postgres}"

TIMESTAMP="$(date +%Y-%m-%d_%H-%M-%S)"
TMP_DIR="$(mktemp -d)"
ARCHIVE_PATH="${BACKUP_ROOT}/secops_backup_${TIMESTAMP}.tar.gz"

cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

mkdir -p "$BACKUP_ROOT"
chmod 700 "$BACKUP_ROOT"

echo "[$(date -Iseconds)] Starting SecOps backup..."

# 1. Dump PostgreSQL database
DB_DUMP_FILE="${TMP_DIR}/database_${PG_DB}_${TIMESTAMP}.sql"

if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -qx "$DOCKER_PG_CONTAINER"; then
  echo "[Backup] Dumping PostgreSQL from Docker container: $DOCKER_PG_CONTAINER"
  docker exec "$DOCKER_PG_CONTAINER" pg_dump -U "$PG_USER" -d "$PG_DB" --clean --if-exists > "$DB_DUMP_FILE"
elif command -v pg_dump >/dev/null 2>&1; then
  echo "[Backup] Dumping PostgreSQL via local pg_dump"
  if [[ -n "${DATABASE_URL:-}" ]]; then
    pg_dump "$DATABASE_URL" --clean --if-exists > "$DB_DUMP_FILE"
  else
    PGPASSWORD="${POSTGRES_PASSWORD:-}" pg_dump -h "${PGHOST:-127.0.0.1}" -U "$PG_USER" -d "$PG_DB" --clean --if-exists > "$DB_DUMP_FILE"
  fi
else
  echo "[Backup] ERROR: Neither running Docker container '$DOCKER_PG_CONTAINER' nor local pg_dump found." >&2
  exit 1
fi

# 2. Copy security audit logs and error logs
if [[ -d "$LOGS_DIR" ]]; then
  echo "[Backup] Copying audit & error logs from $LOGS_DIR"
  mkdir -p "${TMP_DIR}/logs"
  cp -a "${LOGS_DIR}/." "${TMP_DIR}/logs/" 2>/dev/null || true
else
  echo "[Backup] Warning: Logs directory $LOGS_DIR not found, skipping logs."
fi

# 3. Create compressed tar.gz archive and SHA-256 checksum
tar -czf "$ARCHIVE_PATH" -C "$TMP_DIR" .
chmod 600 "$ARCHIVE_PATH"
sha256sum "$ARCHIVE_PATH" > "${ARCHIVE_PATH}.sha256"
chmod 600 "${ARCHIVE_PATH}.sha256"

echo "[Backup] Created archive: $ARCHIVE_PATH ($(du -h "$ARCHIVE_PATH" | cut -f1))"

# 4. Rotate backups older than RETENTION_DAYS
echo "[Backup] Rotating backups older than ${RETENTION_DAYS} days..."
find "$BACKUP_ROOT" -type f \( -name "secops_backup_*.tar.gz" -o -name "secops_backup_*.tar.gz.sha256" \) -mtime +"$RETENTION_DAYS" -delete

echo "[$(date -Iseconds)] Backup completed successfully."
