#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <backup-directory>" >&2
  exit 1
fi

BACKUP_PATH="$1"
MONGO_CONTAINER="${MONGO_CONTAINER:-nktt-mongo-1}"
MONGO_URI="${MONGO_URI:-}"
STORAGE_VOLUME="${STORAGE_VOLUME:-nktt_site_storage}"

MONGO_ARCHIVE="${BACKUP_PATH}/mongo.archive.gz"
STORAGE_ARCHIVE="${BACKUP_PATH}/storage.tar.gz"

if [[ ! -f "${MONGO_ARCHIVE}" || ! -f "${STORAGE_ARCHIVE}" ]]; then
  echo "Error: expected '${MONGO_ARCHIVE}' and '${STORAGE_ARCHIVE}' to exist." >&2
  exit 1
fi

if [[ -f "${BACKUP_PATH}/SHA256SUMS" ]]; then
  echo "Verifying backup checksums..."
  (cd "${BACKUP_PATH}" && sha256sum -c SHA256SUMS)
fi

echo "WARNING: This will OVERWRITE the database and storage volume!"
echo "  Backup source   : ${BACKUP_PATH}"
echo "  Mongo container : ${MONGO_CONTAINER}"
echo "  Storage volume  : ${STORAGE_VOLUME}"
read -r -p "Type 'RESTORE' to continue: " CONFIRM

if [[ "${CONFIRM}" != "RESTORE" ]]; then
  echo "Restore cancelled."
  exit 1
fi

restore_cmd=(mongorestore --archive --gzip --drop)
if [[ -n "${MONGO_URI}" ]]; then
  restore_cmd+=(--uri "${MONGO_URI}")
fi

echo "Restoring MongoDB into container '${MONGO_CONTAINER}'..."
docker exec -i "${MONGO_CONTAINER}" "${restore_cmd[@]}" < "${MONGO_ARCHIVE}"

echo "Restoring storage volume '${STORAGE_VOLUME}'..."
docker run --rm \
  -v "${STORAGE_VOLUME}:/target" \
  -v "${BACKUP_PATH}:/backup:ro" \
  alpine:3.20 \
  sh -c 'find /target -mindepth 1 -delete && tar -xzf /backup/storage.tar.gz -C /target'

echo "Restore complete. Restart the server container to clear any in-memory caches."
