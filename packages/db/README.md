# @jb/db

Prisma schema, migrations and the client factory.

- `pnpm db:up`: start Postgres in Docker (port 5433)
- `pnpm db:migrate`: create or apply migrations (reads `DATABASE_URL` from the root `.env`)
- `pnpm db:generate`: regenerate the client into `src/generated` (git-ignored; runs automatically before typecheck, test and build)

Stock lots and ledgers are written **only** by the API's `StockService`, inside one transaction
that uses `SELECT … FOR UPDATE` (NFR-04).
