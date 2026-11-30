#!/bin/sh
set -eu
: "${BACKUP_DATABASE_URL:?Set BACKUP_DATABASE_URL to a libpq PostgreSQL URL (not SQLAlchemy URL)}"
umask 077
pg_dump "$BACKUP_DATABASE_URL" --format=custom --file="${1:-backup-$(date -u +%Y%m%dT%H%M%SZ).dump}"
