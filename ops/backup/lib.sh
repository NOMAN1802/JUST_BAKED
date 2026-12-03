# Shared helpers for the backup scripts (NFR-07). POSIX sh; runs in the postgres:16-alpine image.
# Connection comes from the standard libpq variables: PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE.

BACKUP_DIR=${BACKUP_DIR:-/backups}

log() { printf '%s [backup] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }
die() {
  log "ERROR: $*" >&2
  exit 1
}

# A database name the scripts may put into SQL: letters, digits and underscores only.
check_db_name() {
  case "$1" in
    '' | *[!A-Za-z0-9_]*) die "invalid database name: '$1'" ;;
  esac
}

# The manifest: one line per table, "table|rows|checksum", taken in one snapshot. The checksum is
# an order-independent sum of a 64-bit hash of each row's text, so a restore can prove that every
# row came back unchanged. Settings are pinned so the row text is the same in every session.
MANIFEST_SQL="SET TimeZone = 'UTC';
SET DateStyle = 'ISO, YMD';
SET IntervalStyle = 'postgres';
SET extra_float_digits = 3;
SET bytea_output = 'hex';
SELECT format(
  'SELECT %L || ''|'' || count(*) || ''|'' || coalesce(sum(hashtextextended(t::text, 0)::numeric), 0) FROM %I.%I t',
  c.relname, n.nspname, c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
ORDER BY c.relname \\gexec"

# Prints the manifest of database $1.
manifest_of() {
  printf '%s\n' "$MANIFEST_SQL" | psql -X -q -At -v ON_ERROR_STOP=1 -d "$1"
}

# "N tables, M rows" totals of a manifest file.
manifest_totals() {
  awk -F'|' '{ t += 1; r += $2 } END { printf "%d tables, %d rows", t, r }' "$1"
}

# The newest backup file of database $1, or nothing.
latest_backup() {
  find "$BACKUP_DIR" -maxdepth 1 -type f -name "$1-*.dump" | sort | tail -n 1
}
