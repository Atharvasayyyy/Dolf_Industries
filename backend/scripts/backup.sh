#!/bin/sh
set -eu
: "${BACKUP_DATABASE_URL:?Set BACKUP_DATABASE_URL to a libpq PostgreSQL URL (not SQLAlchemy URL)}"
umask 077
backup_dir=${BACKUP_DIR:-./backups}
mkdir -p "$backup_dir"
target=${1:-"$backup_dir/backup-$(date -u +%Y%m%dT%H%M%SZ).dump"}
pg_dump "$BACKUP_DATABASE_URL" --format=custom --file="$target"
find "$backup_dir" -type f -name 'backup-*.dump' -mtime +"${BACKUP_RETENTION_DAYS:-14}" -delete
echo "Restore with: pg_restore --clean --if-exists --dbname=\"$BACKUP_DATABASE_URL\" \"$target\""
