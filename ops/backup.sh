#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${PGDATABASE:?Set PGDATABASE and the libpq connection settings}"
: "${BACKUP_DIR:?Mount a private backup destination}"
: "${AGE_RECIPIENT:?Set the public backup recipient}"
[[ -d "$BACKUP_DIR" && "$AGE_RECIPIENT" == age1* ]]
file="$BACKUP_DIR/cricket-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
part=$(mktemp "$BACKUP_DIR/.pending.XXXXXXXX")
trap 'rm -f -- "$part"' EXIT
pg_dump -w --format=custom | age -r "$AGE_RECIPIENT" > "$part"
test -s "$part"
# Publish atomically and refuse to overwrite an existing backup.
ln "$part" "$file"
printf '%s\n' "$file"
