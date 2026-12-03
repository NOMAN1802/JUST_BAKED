#!/bin/sh
# NFR-07: restore a backup into a database, then prove every table came back unchanged.
#
#   restore.sh <file|latest> <target-db>
#
# <file> is a .dump in $BACKUP_DIR (name or path); "latest" takes the newest one of $PGDATABASE.
# Safety:
#   - the .sha256 must match, or nothing is touched;
#   - an existing <target-db> is only replaced with FORCE=1;
#   - restoring over the live database ($PGDATABASE) also needs ALLOW_LIVE=1, and the API and
#     worker must be stopped first (see Doc/BACKUP_RESTORE.md).
set -eu
. "$(dirname "$0")/lib.sh"

[ $# -eq 2 ] || die 'usage: restore.sh <file|latest> <target-db>'
: "${PGDATABASE:?PGDATABASE is not set}"
target=$2
check_db_name "$target"

case "$1" in
  latest) file=$(latest_backup "$PGDATABASE") ;;
  */*) file=$1 ;;
  *) file="$BACKUP_DIR/$1" ;;
esac
[ -n "$file" ] && [ -f "$file" ] || die "no backup file: ${file:-none for $PGDATABASE in $BACKUP_DIR}"
manifest="${file%.dump}.manifest"

if [ "$target" = "$PGDATABASE" ] && [ "${ALLOW_LIVE:-0}" != 1 ]; then
  die "$target is the live database; set ALLOW_LIVE=1 (with the API and worker stopped) to replace it"
fi

[ -f "$file.sha256" ] || die "missing $file.sha256"
(cd "$(dirname "$file")" && sha256sum -c -s "$(basename "$file").sha256") \
  || die "checksum mismatch: $file is damaged"

exists=$(psql -X -At -d postgres -c "SELECT 1 FROM pg_database WHERE datname = '$target'")
if [ -n "$exists" ]; then
  [ "${FORCE:-0}" = 1 ] || die "database $target exists; set FORCE=1 to replace it"
  log "dropping existing database $target"
  psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "DROP DATABASE \"$target\" WITH (FORCE)"
fi

started=$(date +%s)
log "restoring $(basename "$file") into $target"
psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "CREATE DATABASE \"$target\""
pg_restore --no-owner --no-acl --exit-on-error -j "${RESTORE_JOBS:-2}" -d "$target" "$file" \
  || die "pg_restore failed; $target is incomplete, drop it before retrying"

if [ -f "$manifest" ]; then
  manifest_of "$target" >"/tmp/restored.$$"
  if ! diff "$manifest" "/tmp/restored.$$" >"/tmp/restore-diff.$$"; then
    log 'tables that differ (backup < > restored):'
    cat "/tmp/restore-diff.$$" >&2
    rm -f "/tmp/restored.$$" "/tmp/restore-diff.$$"
    die "restored data does not match the backup manifest"
  fi
  rm -f "/tmp/restored.$$" "/tmp/restore-diff.$$"
  log "verified: $(manifest_totals "$manifest") match the backup"
else
  log "WARNING: no manifest for this backup; row-by-row check skipped"
fi
log "restored into $target in $(($(date +%s) - started)) s"
