#!/usr/bin/env bash
set -euo pipefail
umask 077

BACKUP_DIR="${BACKUP_DIR:-/var/backups/nktt}"
MONGO_CONTAINER="${MONGO_CONTAINER:-nktt-mongo-1}"
MONGO_DB="${MONGO_DB:-}"
MONGO_URI="${MONGO_URI:-}"
STORAGE_VOLUME="${STORAGE_VOLUME:-nktt_site_storage}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET_DIR="${BACKUP_DIR}/${STAMP}"

mkdir -p "${TARGET_DIR}"

dump_cmd=(mongodump --archive --gzip)
if [[ -n "${MONGO_URI}" ]]; then
  dump_cmd+=(--uri "${MONGO_URI}")
elif [[ -n "${MONGO_DB}" ]]; then
  dump_cmd+=(--db "${MONGO_DB}")
fi

echo "Backing up MongoDB from container '${MONGO_CONTAINER}'..."
docker exec "${MONGO_CONTAINER}" "${dump_cmd[@]}" > "${TARGET_DIR}/mongo.archive.gz"

echo "Backing up storage volume '${STORAGE_VOLUME}'..."
docker run --rm \
  -v "${STORAGE_VOLUME}:/source:ro" \
  -v "${TARGET_DIR}:/backup" \
  alpine:3.20 \
  tar -czf /backup/storage.tar.gz -C /source .

(
  cd "${TARGET_DIR}"
  sha256sum mongo.archive.gz storage.tar.gz > SHA256SUMS
)

echo "Pruning backups older than ${RETENTION_DAYS} days in '${BACKUP_DIR}'..."
find "${BACKUP_DIR}" -mindepth 1 -maxdepth 1 -type d -mtime "+${RETENTION_DAYS}" -exec rm -rf -- {} +

echo "Backup completed: ${TARGET_DIR}"
