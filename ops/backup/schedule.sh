#!/bin/sh
# NFR-07: automatic daily backup. Runs for ever in the backup container:
#   - once a day at BACKUP_AT (HH:MM in TZ, default 02:00 Asia/Dhaka);
#   - at start-up when there is no backup yet, or today's was missed (server was off at 02:00);
#   - a failed backup is retried an hour later.
# The container's health check fails when the last good backup is over 26 hours old.
set -u
dir=$(dirname "$0")
. "$dir/lib.sh"

: "${PGDATABASE:?PGDATABASE is not set}"
BACKUP_AT=${BACKUP_AT:-02:00}
case "$BACKUP_AT" in
  [0-2][0-9]:[0-5][0-9]) ;;
  *) die "BACKUP_AT must be HH:MM, got '$BACKUP_AT'" ;;
esac
# HHMM as a plain number ("0200" -> 200), without octal surprises.
at=$(printf '%s' "$BACKUP_AT" | tr -d ':' | sed 's/^0*//')
at=${at:-0}

log "daily backup of $PGDATABASE at $BACKUP_AT ($(date +%Z)), kept ${BACKUP_KEEP_DAYS:-30} days, in $BACKUP_DIR"
while true; do
  now=$(date +%H%M | sed 's/^0*//')
  now=${now:-0}
  today=$(date +%Y-%m-%d)
  done_today=$(find "$BACKUP_DIR" -maxdepth 1 -type f -name "$PGDATABASE-${today}_*.dump" 2>/dev/null)
  if [ -z "$(latest_backup "$PGDATABASE" 2>/dev/null)" ] || { [ "$now" -ge "$at" ] && [ -z "$done_today" ]; }; then
    if ! sh "$dir/backup.sh"; then
      printf '%s FAIL backup of %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$PGDATABASE" >>"$BACKUP_DIR/backups.log"
      log 'backup failed; retrying in 1 hour'
      sleep 3600
      continue
    fi
  fi
  sleep 600
done
