# Just Baked: production deployment

The production stack is `docker-compose.prod.yml` plus the root `Dockerfile`. It covers NFR-05 (HTTPS only), NFR-06 (automatic restarts) and NFR-07 (daily backups).

| Service    | What it does                                                                            |
| ---------- | --------------------------------------------------------------------------------------- |
| `postgres` | PostgreSQL 16. Data in the `pgdata` volume; no port open outside Docker.                |
| `migrate`  | Applies pending database migrations, then exits. The API starts only after it succeeds. |
| `api`      | The REST API (`/api/v1`), reachable only inside Docker.                                 |
| `worker`   | Scheduled jobs (sales sync, month-end cost spreading).                                  |
| `web`      | nginx: the app over HTTPS on 443; port 80 only redirects. `/api` is passed to the API.  |
| `backup`   | One backup a day at 02:00 Dhaka, kept 30 days (see `Doc/BACKUP_RESTORE.md`).            |
| `certbot`  | Optional (`--profile letsencrypt`): renews a Let's Encrypt certificate.                 |

Every service restarts by itself after a crash or a server reboot (`restart: unless-stopped`). Logs are capped at 5 × 10 MB per service.

## 1. The server

- A Linux server with Docker Engine and the Compose plugin (`docker compose version`). 2 CPUs, 4 GB RAM and 40 GB of disk is enough for the first years. The first build needs about 5 GB of free space.
- The firewall lets in ports 80 and 443 only (and SSH for you).
- The domain's DNS `A` record points at the server (needed for Let's Encrypt).
- A copy of this repository (`git clone`), on the commit you want to run.

All commands below run in the repository folder. To save typing:

```sh
alias dc='docker compose --env-file .env.production -f docker-compose.prod.yml'
```

On a machine with pnpm, `pnpm prod …` does the same.

## 2. Settings

```sh
cp .env.production.example .env.production
chmod 600 .env.production
```

Fill in `DOMAIN` and three random values:

```sh
openssl rand -hex 24   # POSTGRES_PASSWORD
openssl rand -hex 32   # JWT_ACCESS_SECRET
openssl rand -hex 24   # WORKER_TOKEN
```

Keep a copy of `.env.production` somewhere safe (a password manager). Never commit it: git ignores it.

## 3. First start

```sh
dc up -d --build
dc ps            # all "Up (healthy)"; migrate "Exited (0)"
```

The first build takes 15–20 minutes. Later builds reuse the cached layers.

Until a real certificate is in place, the site uses a **self-signed** certificate, so browsers show a warning. `dc logs web | grep TLS` shows which certificate is in use.

Create the reference data and the first Admin (once). The password is read without echo, so it doesn't land in the shell history:

```sh
read -rs SEED_ADMIN_PASSWORD && export SEED_ADMIN_PASSWORD
dc run --rm -e SEED_ADMIN_USERNAME=admin -e SEED_ADMIN_PASSWORD migrate pnpm db:seed
unset SEED_ADMIN_PASSWORD
```

Then open `https://<DOMAIN>`, sign in as `admin`, and set up the master data (Setup screens or Excel import).

## 4. HTTPS certificate

Pick one. The web server picks the certificate when it starts.

**Let's Encrypt** (free, renews itself). The domain must already point at this server.

```sh
dc --profile letsencrypt run --rm --entrypoint certbot certbot certonly --webroot \
  -w /var/www/certbot -d <DOMAIN> --email <your email> --agree-tos --no-eff-email
dc restart web
dc --profile letsencrypt up -d certbot     # renews twice a day; nginx reloads every 12 hours
```

**Your own certificate** (from the client's provider): put `fullchain.pem` (certificate plus chain) and `privkey.pem` in `ops/nginx/certs/`, then `dc restart web`. Git ignores them.

**Self-signed:** the default when neither of the above exists. Use it only for a first start or a test server.

## 5. Updates and rollback

Take a backup first, then build and start the new version:

```sh
dc run --rm backup sh /ops/backup.sh
git pull
TAG=$(git rev-parse --short HEAD) dc up -d --build
```

The `migrate` service applies new migrations before the API starts. If a migration fails, the new API doesn't start; read `dc logs migrate`.

**Roll back the code** by starting the images of an earlier tag: `TAG=<earlier tag> dc up -d`. Migrations are not undone, so if the release changed the database, restore the backup taken before the update (`Doc/BACKUP_RESTORE.md`).

## 6. Backups

- Backups land in `./backups` (or in `BACKUP_PATH`). **Copy that folder off the server every day.** Where to copy it is still an open item with the client.
- `dc ps backup` shows `healthy` while the last backup is less than 26 hours old.
- Before go-live and monthly after, run the drill: `dc run --rm backup sh /ops/drill.sh`. It restores the newest backup into a scratch database and checks every row.

## 7. Everyday checks

| Question              | Command                                          |
| --------------------- | ------------------------------------------------ |
| Is everything up?     | `dc ps`                                          |
| What went wrong?      | `dc logs --tail 200 api` (or `worker`, `web`, …) |
| Is the API answering? | `curl -fsS https://<DOMAIN>/api/v1/health`       |
| Restart one service   | `dc restart api`                                 |
| Stop / start all      | `dc down` / `dc up -d` (data stays in volumes)   |

Never run `dc down -v`: it deletes the database volume.

## Trying it on a PC

Set `DOMAIN=localhost`, `HTTP_PORT=8080` and `HTTPS_PORT=8443` in `.env.production`, then open `https://localhost:8443` and accept the self-signed certificate warning. The HTTP → HTTPS redirect points at port 443, so on a PC open the HTTPS address directly.
