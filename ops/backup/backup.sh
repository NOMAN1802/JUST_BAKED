#!/bin/sh
# NFR-07: one consistent backup of $PGDATABASE into $BACKUP_DIR, then old backups are pruned.
#
# Writes three files named <db>-<YYYY-MM-DD_HHMMSS>:
#   .dump      pg_dump custom format (compressed; restore with restore.sh)
#   .manifest  rows and a checksum per table, taken in the SAME snapshot as the dump
#   .sha256    checksum of the .dump file
# Backups older than BACKUP_KEEP_DAYS (default 30) are deleted, but only after a good backup.
set -eu
. "$(dirname "$0")/lib.sh"

: "${PGDATABASE:?PGDATABASE is not set}"
check_db_name "$PGDATABASE"
KEEP_DAYS=${BACKUP_KEEP_DAYS:-30}
mkdir -p "$BACKUP_DIR"

name="$PGDATABASE-$(date +%Y-%m-%d_%H%M%S)"
work=$(mktemp -d)
pid=''
cleanup() {
  exec 3>&- 2>/dev/null || true
  [ -n "$pid" ] && kill "$pid" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT
started=$(date +%s)
log "backing up $PGDATABASE to $name.dump"

# Hold one read-only snapshot open in a psql session, so the dump and the manifest see exactly
# the same data while the app keeps running.
mkfifo "$work/ctl"
psql -X -q -At -v ON_ERROR_STOP=1 <"$work/ctl" >"$work/psql.out" 2>&1 &
pid=$!
exec 3>"$work/ctl"
printf '%s\n' \
  'BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY;' \
  "SELECT pg_export_snapshot() \\g $work/snapshot" >&3

i=0
while [ ! -s "$work/snapshot" ]; do
  kill -0 "$pid" 2>/dev/null || die "psql stopped: $(cat "$work/psql.out")"
  i=$((i + 1))
  [ "$i" -le 300 ] || die 'no snapshot after 30 s'
  sleep 0.1
done
snapshot=$(head -n 1 "$work/snapshot")

pg_dump -Fc -Z 6 --no-owner --no-acl --snapshot="$snapshot" -f "$work/$name.dump" \
  || die 'pg_dump failed'

# The manifest from the same snapshot; \o closes the file so it is complete before COMMIT.
printf '%s\n' "\\o $work/$name.manifest" "$MANIFEST_SQL" '\o' 'COMMIT;' '\q' >&3
exec 3>&-
wait "$pid" || die "manifest failed: $(cat "$work/psql.out")"
pid=''
[ -s "$work/$name.manifest" ] || die 'empty manifest'

# The archive must be readable before it counts as a backup.
pg_restore --list "$work/$name.dump" >/dev/null || die 'the dump cannot be read back'
(cd "$work" && sha256sum "$name.dump" >"$name.dump.sha256")

# Move into place; the .dump last, so a listed .dump always has its manifest and checksum.
mv "$work/$name.manifest" "$work/$name.dump.sha256" "$BACKUP_DIR/"
mv "$work/$name.dump" "$BACKUP_DIR/"
date -u +%Y-%m-%dT%H:%M:%SZ >"$BACKUP_DIR/last-success"

size=$(du -h "$BACKUP_DIR/$name.dump" | cut -f1)
summary="$name.dump, $size, $(manifest_totals "$BACKUP_DIR/$name.manifest"), $(($(date +%s) - started)) s"
log "OK $summary"
printf '%s OK %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$summary" >>"$BACKUP_DIR/backups.log"

# Keep BACKUP_KEEP_DAYS days (NFR-07: 30).
old=$(find "$BACKUP_DIR" -maxdepth 1 -type f -name "$PGDATABASE-*" -mmin +$((KEEP_DAYS * 1440)))
if [ -n "$old" ]; then
  printf '%s\n' "$old" | while read -r f; do rm -f "$f"; done
  log "removed $(printf '%s\n' "$old" | grep -c '\.dump$') backup(s) older than $KEEP_DAYS days"
fi
