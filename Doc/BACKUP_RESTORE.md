# Backups and restore (NFR-07)

NFR-07: _automatic daily database backup kept for 30 days; restore tested before go-live._

## How it works

- The `backup` service in `docker-compose.yml` runs `ops/backup/schedule.sh`. It uses the `postgres:16-alpine` image, so `pg_dump` matches the server.
- It backs up once a day at **02:00 Asia/Dhaka** (`BACKUP_AT`). It also backs up at start-up if no backup exists yet, or if today's was missed because the server was off at 02:00. A failed backup is retried an hour later.
- Backups older than **30 days** (`BACKUP_KEEP_DAYS`) are deleted, but only after a new backup has succeeded.
- Files go to `./backups` on the host (ignored by git). Each backup is three files named `justbaked-YYYY-MM-DD_HHMMSS`:

  | File        | What                                                                                  |
  | ----------- | ------------------------------------------------------------------------------------- |
  | `.dump`     | `pg_dump` custom format, compressed                                                   |
  | `.manifest` | each table's row count and a checksum of its rows, from the same snapshot as the dump |
  | `.sha256`   | the dump's checksum, so a damaged file is caught before anything is restored          |

- The dump and the manifest come from one read-only snapshot, so a backup is consistent while staff keep working.
- Every restore checks the `.sha256`, restores, then recomputes the manifest. It fails if any table's rows differ.
- Logs: `backups/backups.log` (each backup) and `backups/drills.log` (each restore drill). The container is _unhealthy_ when the last good backup is more than 26 hours old.

## Commands

Run from the repository root in PowerShell. In Git Bash, first run `export MSYS_NO_PATHCONV=1`, because Git Bash rewrites `/backups/...` paths.

```powershell
pnpm db:backup
```

```powershell
pnpm db:restore-drill
```

```powershell
pnpm db:restore latest justbaked_copy
```

- `db:backup`: one backup now.
- `db:restore-drill`: restores the newest backup into `justbaked_restore_drill`, verifies every table and the migrations, records the result in `drills.log`, then drops the copy. Set `KEEP=1` to keep the copy for a look around.
- `db:restore <file|latest> <database>`: restores into the database you name. `<file>` is a file name in `backups/`.

To run the daily schedule on this machine: `docker compose --profile backup up -d backup`.

Safety rules in `restore.sh`:

- A damaged file (checksum mismatch) is refused before anything is touched.
- An existing database is replaced only with `FORCE=1`.
- The live database (`justbaked`) is replaced only with `ALLOW_LIVE=1`.
- Database names may hold only letters, digits and `_`.

## Recovering after a disaster

1. Stop the API and the worker so nothing writes while you restore.
2. Restore the newest good backup into a new database and check it: `pnpm db:restore latest justbaked_restored`. It must end with "verified: … match the backup".
3. Choose one:
   - point `DATABASE_URL` at `justbaked_restored`; or
   - restore over the live database: `docker compose run --rm --no-deps -e ALLOW_LIVE=1 -e FORCE=1 backup sh /ops/restore.sh latest justbaked`.
4. Start the API and the worker. Log in, open the dashboard and the live stock screen, and look at the last purchase and production.
5. Anything entered after the backup's time is lost and must be entered again. Check the backup's time in its file name.

## Before go-live and after

- **Copy backups off the server.** `./backups` sits on the same disk as the database, so a disk failure loses both. Sync the folder daily to another disk or to cloud storage (the client decides where; see the open items in `Doc/WORKLOG.md`).
- **Protect the copies.** A backup holds all business data and the users' password hashes.
- **Run `pnpm db:restore-drill` before go-live** (NFR-07), then monthly and after any database upgrade. Keep `drills.log`.
- In production, take `PGPASSWORD` from the server's `.env`, not the development value in `docker-compose.yml`.

## Measured (3 Dec 2026, development laptop)

| Database                              | Size                         | Backup | Restore and verify |
| ------------------------------------- | ---------------------------- | ------ | ------------------ |
| Development (`justbaked`)             | 359 rows, 164 KB dump        | 3 s    | 4 s                |
| 12-month load test (`justbaked_load`) | 1.1 million rows, 74 MB dump | 23 s   | 18 s               |

The load-test backup was taken while another session inserted and updated rows every 20 ms. The restore still matched the manifest exactly, which proves the snapshot is consistent. Five failure cases were tested, and each was refused with a clear message:

- a damaged file;
- a manifest that doesn't match the data;
- restoring over the live database;
- an existing database without `FORCE=1`;
- an invalid database name.

A one-character change in one row was also caught by the checksum.
