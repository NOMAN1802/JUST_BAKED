# Just Baked on Vercel

The live site is **https://justbaked.vercel.app**. It is a second way to run the app. The Docker Compose stack in [DEPLOY.md](DEPLOY.md) still works for the client's own server.

## How it is put together

| Part           | On Vercel                                                                                                                                           |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web app        | `apps/web` built by Vite and served as static files from `apps/web/dist`. Every path that is not `/api/*` falls back to `index.html`.               |
| API            | One serverless function, `api/index.mjs`. It re-exports `apps/api/dist/vercel.mjs`, which is the same Express app as `server.ts`, without `listen`. |
| Database       | Neon Postgres, added from the Vercel Marketplace, in Singapore. The app uses the pooled `DATABASE_URL`.                                             |
| Scheduled jobs | Vercel Cron in `vercel.json` calls the internal endpoints with GET and `Authorization: Bearer <CRON_SECRET>`.                                       |
| Region         | `sin1` (Singapore), the region closest to Dhaka.                                                                                                    |

The settings live in `vercel.json`:

- the install command uses `node-linker=hoisted`
- the build command
- rewrites and cron jobs
- the security headers, which are the same as the nginx ones

## Runtime packages

The API bundle includes the `@jb/*` packages, but not the npm packages they import. The function only gets packages that `apps/api/package.json` lists. That is why the API also lists `@prisma/adapter-pg`, `@prisma/client`, `decimal.js` and `pdfkit`. When a `@jb/*` package gains a new runtime dependency, add it to `apps/api` too. Otherwise the function fails with `ERR_MODULE_NOT_FOUND`, which you can see with `vercel logs <deployment-url>`.

## Environment variables (Vercel project → Settings → Environment Variables)

| Name                           | Value                                                           |
| ------------------------------ | --------------------------------------------------------------- |
| `DATABASE_URL`                 | Set by the Neon integration (pooled).                           |
| `JWT_ACCESS_SECRET`            | A random string of at least 32 characters.                      |
| `WORKER_TOKEN`                 | A random string of at least 24 characters.                      |
| `CRON_SECRET`                  | The same value as `WORKER_TOKEN`. Vercel Cron sends it.         |
| `CORS_ORIGIN`                  | `https://justbaked.vercel.app`                                  |
| `TRUST_PROXY`                  | `true`                                                          |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1`, so Vercel uses the repo's pnpm version (`packageManager`). |

Do not set `NODE_ENV`. Vercel already runs functions with `production`, and setting it at build time makes pnpm skip the build tools. The variables are set for **Production** only, so preview deployments never touch the live database.

## Limits compared with the Docker setup

- **File size:** Vercel caps a request at 4.5 MB. The purchase attachment (FR-PUR-01) and the sales import file (FR-SAL-02) are therefore limited to 3 MB everywhere, because base64 makes them about 4 MB. A bigger sales file must be split.
- **Scheduled jobs:** the free Hobby plan runs a cron job at most once a day.
  - Month-end spreading runs every day at 00:30 Dhaka (18:30 UTC). Running it again for a month already spread changes nothing, so the 1st of the month is always covered.
  - The sales sync runs once a day. A paid plan can run it every 5 minutes; change its `schedule` in `vercel.json`.
- **Login rate limit:** this is kept in memory, so each function instance counts on its own. Account lockout after failed passwords is stored in the database and still works.
- **Backups:** `pnpm db:backup` is for the Docker database. Neon keeps its own point-in-time history. Restore drills (NFR-07) for this deployment use Neon branches.

## Updating the database schema

Migrations are not run during the build. Run them from a computer, against Neon's direct (unpooled) URL:

```powershell
$env:DATABASE_URL = "<DATABASE_URL_UNPOOLED from the Vercel project>"
pnpm --filter @jb/db db:deploy
```

The Neon project is `lively-thunder-26188400` (production branch). Its connection strings are kept in a git-ignored `.env.neon`, not in `.env`. `.env` keeps the local Docker database, which the API tests wipe.

The first time, also run `pnpm db:seed` with `SEED_ADMIN_PASSWORD` set. This creates roles, settings, the organisation and the first Admin. Then sign in, and change the Admin password.

## Deploying a new version

```powershell
vercel deploy --prod
```

Run it from the repo root after `pnpm check` passes. Run any new migrations first.
