# Just Baked – Supply Management System

A web app that tracks raw materials from purchase → store → recipe production → finished food → imported sales,
with true FIFO cost and margin. **The spec is the source of truth:** `Doc/Just_Baked_SRS.pdf` (requirement IDs such as
`FR-PUR-04`, rules `BR-xx`, acceptance tests `AT-xx`) and `Doc/Just_Baked_PRD.pdf`. The build plan is `Doc/PROJECT_PLAN.md`; progress, decisions and the next step are in `Doc/WORKLOG.md` (update it at the end of each phase).

## Working rules

1. Every task names the SRS IDs it implements. Do not build features that are not in the SRS (there is no POS, no accounting ledgers, no payroll).
2. Work in vertical slices: contracts → domain (with tests) → db → api → web. One module per session.
3. Before calling work done, `pnpm check` must pass (lint, typecheck, test and build across the monorepo).
4. Keep changes inside the package you are working on. Read that package's README first.

## Monorepo map

| Path                 | What                                                            | May import                     |
| -------------------- | --------------------------------------------------------------- | ------------------------------ |
| `packages/contracts` | Zod schemas, types, permission/status enums                     | –                              |
| `packages/domain`    | Pure business rules (FIFO, landed cost, oil allocation, margin) | contracts                      |
| `packages/db`        | Prisma schema, migrations, client factory                       | –                              |
| `packages/ui`        | Design system (tokens, ShellLayout, StatCard, StatusBadge …)    | –                              |
| `packages/reports`   | Report tables → Excel and A4 PDF (exceljs, pdfkit)              | –                              |
| `packages/config`    | Shared tsconfig and ESLint presets                              | –                              |
| `apps/api`           | Express 5 REST API, `/api/v1`, modules in `src/modules/<name>/` | contracts, domain, db, reports |
| `apps/web`           | React 19 + Vite + Tailwind v4 + RTK Query                       | contracts, ui                  |
| `apps/worker`        | Scheduled jobs (sales sync, month-end spreading)                | contracts, domain, db          |
| `apps/e2e`           | Playwright browser tests for SRS 10.1 AT-01…12 (own DB + ports) | contracts, db                  |

## Never

- Never use JS `number` math for money or quantities. Use `@jb/domain`'s `dec`, `roundMoney` and `roundQty`.
- Never write stock lots or ledgers outside the stock module's services (`stock.service.ts`, `finished.service.ts`; one DB transaction, `FOR UPDATE`).
- Never edit an approved record. Correct it with a reversal or an adjustment (BR-13).
- Never let stock be typed by hand or go negative (BR-12). Sales imports are the only exception, and they are flagged.
- Never hard-delete master data. Set `active = false` (FR-SET-13).
- Never check permissions only in the UI. Every API route uses `authorize(module, action)` (NFR-05); kitchen-scoped data uses `kitchenScope(req)` (FR-USR-04).
- Never write audit rows outside `writeAudit(tx, auditMeta(req), …)`, and pass the transaction client so the log commits with the change.
- Never put business calculations in controllers or React components.
- Never commit `.env` files or secrets.

## Conventions

- TypeScript strict, ESM, `@jb/*` workspace packages exported straight from `src` (no build step).
- API modules: `x.route.ts`, `x.controller.ts`, `x.service.ts`, `x.validation.ts`. Responses use the `ApiSuccess<T>` / `ApiError` types.
- Money and quantities cross the wire as decimal strings. Display uses `formatMoney` (৳) and `formatDate` (DD/MM/YYYY, Asia/Dhaka).
- The UI uses `@jb/ui` first. Brand colour tokens: `brand`, `brand-dark`, `brand-light`, `success`, `warning`, `danger`.
- Kitchen screens (production, oil batch, leftovers) need 48 px touch targets and must work on a 10" tablet.

## Stock and approvals (Phase 4 pattern)

- Stock moves ONLY through `apps/api/src/modules/stock/stock.service.ts` (`receive`, `consume`, `restateLot`, `returnToLots`) for materials and `stock/finished.service.ts` (`receiveFinished`, `consumeFinished`, `consumeFinishedMany` for many takes of one item such as a sales import, `returnFinishedToLots`, `removeUnusedFinishedLot`) for finished food, inside the caller's transaction. They lock the stock row, write lots and ledger rows, and raise or resolve low-stock alerts. Record which lot gave what (`ProductionLotUse`) so a reversal returns stock to the same lots.
- Records needing approval use `lib/workflow.ts` (`assertEditable`, `assertNotOwnRecord`, `assertDateAllowed`) and a status `claim` (updateMany on the expected status) so two approvers can never act twice.
- Notify with `notifyRoles` / `notifyUser` (routing comes from `notification_rules`, FR-NTF-02).
- Document and lot numbers come from `nextNumber(tx, series, prefix)`, which is gapless and transaction-safe.

## Adding or changing a master list (Phase 3 pattern)

Master lists share one generic stack. To add one:

1. `packages/db/prisma/schema.prisma`: the model (with `active`), then `pnpm db:migrate`.
2. `packages/contracts/src/master.ts`: create schema, DTO, and an entry in `MASTER_RESOURCES` (label + permission module).
3. `apps/api/src/modules/master/resources.ts`: a `ResourceDef` (toDto, toData, validate, Excel columns).
4. `apps/web/src/pages/setup/masterConfigs.tsx`: columns and form fields; add it to a group in `SetupHubPage`.
   CRUD, switching off, delete-if-unused, audit, Excel template/export/import and the screens then come for free.
   Update schemas must use `partialWithoutDefaults` (never `.partial()` on a schema with defaults).

## Commands

```
pnpm install
pnpm db:up            # Postgres in Docker on :5433
pnpm db:migrate       # Prisma migrate dev
pnpm db:seed          # roles, settings, org, first Admin (needs SEED_ADMIN_PASSWORD in .env)
pnpm dev              # web :5173, api :5000, worker
pnpm check            # lint + typecheck + test + build (must be green; API tests need `pnpm db:up`)
pnpm --filter @jb/domain test
pnpm prod up -d --build   # production stack (docker-compose.prod.yml + .env.production); guide: Doc/DEPLOY.md
pnpm e2e              # Playwright AT-01…12 in Chrome (needs `pnpm db:up`; own DB justbaked_e2e, ports 5100/5174)
```
