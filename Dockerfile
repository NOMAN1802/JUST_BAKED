# syntax=docker/dockerfile:1.7
# Production images for Just Baked, built from one workspace install (docker-compose.prod.yml).
#   api     Express API (bundled with the @jb/* packages) on :5000
#   worker  scheduled jobs (sales sync, month-end spreading)
#   web     nginx: the built React app over HTTPS, /api proxied to the API
#   tools   the full workspace: Prisma migrations (`migrate` service) and the first-Admin seed

ARG NODE_IMAGE=node:24-alpine
ARG NGINX_IMAGE=nginx:1.29-alpine

# ── workspace install and build ──────────────────────────────────────────────
FROM ${NODE_IMAGE} AS build
# openssl: Prisma's schema engine (migrations) needs it on Alpine.
RUN apk add --no-cache openssl && npm install -g pnpm@12.11.2
ENV CI=true
WORKDIR /repo
# Fetch packages from the lockfile alone, so this layer is reused until dependencies change.
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store pnpm fetch
# Only what the build needs, so changes to ops/ or the compose files don't rebuild the workspace.
COPY package.json turbo.json ./
COPY packages ./packages
COPY apps ./apps
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --offline
RUN pnpm --filter @jb/db db:generate \
 && pnpm --filter @jb/api --filter @jb/worker --filter @jb/web build
# Production dependencies only, in a flat node_modules: the bundles import npm packages that
# belong to the @jb/* packages they inline (Prisma, decimal.js, exceljs, pdfkit…).
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm --filter @jb/api deploy --prod --legacy --config.node-linker=hoisted /out/api \
 && pnpm --filter @jb/worker deploy --prod --legacy --config.node-linker=hoisted /out/worker \
 && cp -r apps/api/dist /out/api/dist \
 && cp -r apps/worker/dist /out/worker/dist

# ── migrations and seed ──────────────────────────────────────────────────────
FROM build AS tools
WORKDIR /repo/packages/db
CMD ["pnpm", "db:deploy"]

# ── API ──────────────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS api
ENV NODE_ENV=production API_PORT=5000 TZ=Asia/Dhaka
RUN apk add --no-cache tzdata
WORKDIR /app
COPY --from=build --chown=node:node /out/api ./
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5000/api/v1/health > /dev/null || exit 1
CMD ["node", "--enable-source-maps", "dist/server.mjs"]

# ── worker ───────────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS worker
ENV NODE_ENV=production TZ=Asia/Dhaka
RUN apk add --no-cache tzdata
WORKDIR /app
COPY --from=build --chown=node:node /out/worker ./
USER node
CMD ["node", "dist/index.mjs"]

# ── web (nginx) ──────────────────────────────────────────────────────────────
FROM ${NGINX_IMAGE} AS web
ENV TZ=Asia/Dhaka
# openssl: the start-up script makes a temporary self-signed certificate when none is mounted.
RUN apk add --no-cache openssl tzdata
COPY ops/nginx/templates/ /etc/nginx/templates/
COPY ops/nginx/snippets/ /etc/nginx/snippets/
# Start-up scripts run only when the container command is nginx itself (the image's default).
COPY --chmod=755 ops/nginx/15-certificate.sh /docker-entrypoint.d/15-certificate.sh
COPY --chmod=755 ops/nginx/40-reload-certificates.sh /docker-entrypoint.d/40-reload-certificates.sh
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 80 443
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/healthz > /dev/null || exit 1
