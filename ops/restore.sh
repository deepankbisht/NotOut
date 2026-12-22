#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${PGDATABASE:?Select a fresh scratch database}"
: "${RESTORE_EMPTY_DATABASE:?Confirm the scratch database name}"
: "${AGE_IDENTITY:?Supply the offline decryption key path}"
test -f "${1:?Pass an encrypted dump}"
[[ "$PGDATABASE" == "$RESTORE_EMPTY_DATABASE" && "$PGDATABASE" =~ ^[a-zA-Z_][a-zA-Z_0-9]*$ ]]
target=$(psql -X -w -At -v ON_ERROR_STOP=1 -c "SELECT current_database() WHERE NOT EXISTS (
  SELECT FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname NOT IN ('public','information_schema')
) AND NOT EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace)")
if [[ "$target" != "$PGDATABASE" ]]; then
  echo 'Restore requires an empty database' >&2
  exit 1
fi
# Authenticate the entire archive before giving pg_restore a transaction.
dump=$(mktemp "${TMPDIR:-/tmp}/cricket-restore.XXXXXXXX")
trap 'rm -f -- "$dump"' EXIT
age -d -i "$AGE_IDENTITY" "$1" > "$dump"
pg_restore -w --single-transaction --exit-on-error --no-owner --no-privileges -d "$PGDATABASE" "$dump"
psql -X -w -At -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM cricket.runs'
