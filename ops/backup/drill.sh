#!/bin/sh
# NFR-07 restore drill: restore a backup (default: the newest) into a scratch database, check that
# every table matches the backup's manifest and that the schema is at the latest migration, log
# the result in $BACKUP_DIR/drills.log, then drop the scratch database (KEEP=1 keeps it).
#
#   drill.sh [file]
set -eu
. "$(dirname "$0")/lib.sh"

: "${PGDATABASE:?PGDATABASE is not set}"
check_db_name "$PGDATABASE"
scratch="${PGDATABASE}_restore_drill"
file=${1:-latest}
[ "$file" != latest ] || file=$(latest_backup "$PGDATABASE")
[ -n "$file" ] || die "no backups of $PGDATABASE in $BACKUP_DIR"
case "$file" in */*) ;; *) file="$BACKUP_DIR/$file" ;; esac

record() {
  printf '%s %s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" "$2" >>"$BACKUP_DIR/drills.log"
}
started=$(date +%s)
log "restore drill: $(basename "$file") -> $scratch"
if ! FORCE=1 sh "$(dirname "$0")/restore.sh" "$file" "$scratch"; then
  record FAIL "$(basename "$file"): restore or verification failed"
  die 'restore drill FAILED'
fi

# The restored schema must have every migration finished, none rolled back.
last=$(psql -X -At -d "$scratch" -c \
  "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name DESC LIMIT 1")
pending=$(psql -X -At -d "$scratch" -c \
  "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL")
if [ "$pending" != 0 ]; then
  record FAIL "$(basename "$file"): $pending unfinished migration(s)"
  die 'restore drill FAILED: unfinished migrations in the backup'
fi

totals=$(manifest_totals "${file%.dump}.manifest")
seconds=$(($(date +%s) - started))
[ "${KEEP:-0}" = 1 ] || psql -X -q -d postgres -c "DROP DATABASE \"$scratch\" WITH (FORCE)"
record OK "$(basename "$file"): $totals verified, schema at $last, $seconds s"
log "restore drill OK: $totals verified, schema at $last, $seconds s"
