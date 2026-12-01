# @jb/api

Express 5 REST API under `/api/v1`.

Each module lives in `src/modules/<name>/` and holds `*.route.ts`, `*.controller.ts`, `*.service.ts` and `*.validation.ts`
(the same pattern as INV-KINPOWER). Request and response shapes come from `@jb/contracts`, and every calculation comes from `@jb/domain`.
Controllers never contain business math.

- `pnpm --filter @jb/api dev`: watch mode on port 5000
- `pnpm --filter @jb/api test`: Vitest + Supertest

## Auth and permissions (Phase 2)

- `POST /auth/login` returns a 15-minute access token and sets an httpOnly refresh cookie (`jb_rt`, rotated on every `/auth/refresh`).
- `authenticate` checks the session in the database on every request, so logout, deactivation and the idle timeout (`session.idleMinutes`, default 30) apply at once.
- `authorize(module, action)` guards each route; the Admin role always passes. `kitchenScope(req)` gives the kitchen a kitchen-only role is limited to.
- After 5 failed logins the account locks for 15 minutes (settings `auth.maxFailedLogins`, `auth.lockMinutes`).
- Every change goes through `writeAudit`. The `audit_logs` table rejects UPDATE and DELETE with a database trigger.

## Tests

`test/` holds integration tests against a real Postgres database (`DATABASE_URL_TEST`, default `justbaked_test`).
The test setup creates that database, wipes it and runs migrations. Start Postgres first with `pnpm db:up`.
