# Just Baked: Supply Management System Project Plan

**Inputs:** `Doc/Just_Baked_PRD.pdf`, `Doc/Just_Baked_SRS.pdf` (both dated 1 Dec 2026), the INV-KINPOWER repo (design and UI reference), and the Facebook reel by Sharif Mohammad Nasrullah (working method).
**Stack decision:** a Turborepo monorepo with pnpm workspaces and TypeScript throughout.

---

## 0. How we build it (lessons from the reel)

The reel opens with a common complaint from students: when a project starts in Cursor or Claude Code, the first 20 minutes feel like magic, and then things fall apart. Only the opening line was readable without a Facebook login, so the points below are the standard fix for that problem, not a transcript of the video.

1. **Spec before code.** The PRD and SRS already exist. Every task points at an SRS ID (`FR-PUR-04`, `BR-03`, `AT-05`). If the AI is not given an ID, it is not given the task.
2. **Write `CLAUDE.md` / `AGENTS.md` on day 1.** It holds the stack, folder rules, naming rules, the "never" list (never edit approved records, never type stock by hand, never put business math in a controller), and the commands to run.
3. **Contracts first.** Zod schemas and types go in `packages/contracts` before any screen or endpoint. Web and API both import them, so the AI cannot invent field names.
4. **Build the hard core first, with tests.** FIFO, landed cost, oil allocation and extra-cost spreading live in `packages/domain` as pure functions. The SRS acceptance tests (AT-01 to AT-07) become unit tests that run **before** any UI exists (NFR-11).
5. **Small vertical slices.** Each slice is one module, end to end (DB → API → UI → test), in one AI session. Each ends with a commit and a green CI run.
6. **Gates, not vibes.** `turbo run lint typecheck test build` must pass before a slice is called done. Review every diff.
7. **Keep context small.** Each package has its own short README, so an AI session reads only the package it works in.

---

## 1. Monorepo layout

```
just_baked/
├─ apps/
│  ├─ web/            React 19 + Vite + Tailwind v4 + RTK Query (admin + kitchen UI)
│  ├─ api/            Express + TypeScript REST API (module pattern from INV-KINPOWER)
│  └─ worker/         Scheduled jobs: sales API sync, month-end cost spreading, alerts, backups check
├─ packages/
│  ├─ contracts/      Zod schemas + inferred TS types + permission/module enums (shared by web & api)
│  ├─ domain/         Pure business engine: units, FIFO, landed cost, oil allocation, extra costs, margin
│  ├─ db/             Prisma schema, migrations, seed (1 branch/store/kitchen, 4 roles, units)
│  ├─ ui/             Design system: tokens, ShellLayout, Sidebar, StatCard, StatusBadge, DataTable, forms
│  ├─ reports/        Excel (exceljs) + PDF (pdfmake/pdfkit) A4 report builders with header/footer
│  └─ config/         Shared tsconfig, eslint, prettier, tailwind preset
├─ Doc/               PRD, SRS, this plan, ADRs
├─ turbo.json
├─ pnpm-workspace.yaml
├─ CLAUDE.md
└─ .github/workflows/ci.yml
```

**Dependency direction (enforced by lint):**
`web → ui, contracts` · `api → domain, db, contracts, reports` · `worker → domain, db, contracts` · `domain → contracts` only (no DB, no HTTP).

**`turbo.json` pipeline:** `build` (dependsOn `^build`), `dev` (persistent, no cache), `lint`, `typecheck`, `test` (dependsOn `^build`), `db:generate`, `db:migrate`.

---

## 2. Tech choices

| Area           | Choice                                                                                                       | Why                                                                                                                                                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo       | Turborepo + pnpm                                                                                             | You asked for it; caching and a shared toolchain                                                                                                                                                                                                        |
| Frontend       | React 19, Vite 7, Tailwind v4, React Router 7, RTK Query, Recharts, Headless UI, lucide/heroicons, sonner    | Same stack as INV-KINPOWER, so you can reuse its patterns and components                                                                                                                                                                                |
| Forms          | react-hook-form + zodResolver (schemas from `contracts`)                                                     | One validation source for client and server                                                                                                                                                                                                             |
| Backend        | Express + TS, `module/{route,controller,service,validation}` pattern                                         | Same structure as INV-KINPOWER, which you already know                                                                                                                                                                                                  |
| **Database**   | **PostgreSQL + Prisma** (changed from MongoDB)                                                               | The SRS needs multi-row ACID transactions with row locks on stock lots (NFR-04), ledgers with running balances, strict relations, `numeric(14,3)` quantities and `numeric(14,2)` money (BR-14). Postgres does this natively with `SELECT … FOR UPDATE`. |
| Money/qty math | `decimal.js` in `domain`                                                                                     | Avoids float rounding errors in FIFO and cost allocation                                                                                                                                                                                                |
| Jobs           | `pg-boss` (queue in Postgres) in `apps/worker`                                                               | Hourly sales sync with retry/back-off (SRS 8.1), month-end spreading, no Redis to run                                                                                                                                                                   |
| Auth           | JWT access + refresh (httpOnly cookie), bcrypt/argon2, lockout after 5 failed logins, 30-minute idle timeout | FR-USR-06/07, NFR-05                                                                                                                                                                                                                                    |
| Files          | xlsx import/export via `exceljs`; CSV via `papaparse`                                                        | FR-SET-12, FR-SAL-02                                                                                                                                                                                                                                    |
| Testing        | Vitest (domain, api), Supertest (api), Playwright (key flows)                                                | AT-01 to AT-12 automated                                                                                                                                                                                                                                |
| Hosting        | Docker Compose: api + worker + postgres + nginx(web), HTTPS                                                  | NFR-05/06/07; client hosting still open                                                                                                                                                                                                                 |

---

## 3. Design and UI (based on INV-KINPOWER)

Reuse the reference app's look and structure, and rebrand it warm for a bakery.

**Carry over as-is (moved into `packages/ui`):**

- `ShellLayout`: full-height flex with a dark collapsible `Sidebar`, a `Topbar` (search, notification bell, user menu) and a scrollable `main` on `bg-slate-50`.
- `StatCard` (small uppercase label, bold value, trend %, icon chip), `TrendPill`, `StatusBadge`, `StockAlert`, `InventoryStats`, `ExportButton`, `SpreadsheetTable`, `ErrorBoundary`, `Loader`, `ErrorState`, `ImageUpload`, `ProtectedAction`.
- Patterns: RTK Query `baseApi` with re-auth on 401, `usePermissions` plus `PermissionRoute`/`ProtectedRoute`, a sidebar nav filtered by permission, and print/PDF pages.
- Font: DM Sans / Inter. Card shadow `0 20px 45px rgba(15,23,42,.08)`.

**Change for Just Baked:**

- **Brand tokens** in `packages/ui/tokens.css` (`@theme`): swap the indigo `#5C6CFF` for a warm bakery primary (for example caramel `#C46A2B`, dark `#8F4A1C`, light `#FBEADC`). Keep success `#14C08A`, warning `#FFB347` and danger `#FF5F6D`. The logo slot shows "Just Baked" as text until the client sends a logo.
- **StatusBadge statuses** follow the SRS workflow: `draft`, `submitted`, `approved`, `rejected`, `reversed`, `open`, `closed`, `locked`, `provisional`, `final`, `active`, `resolved`.
- **Kitchen mode** (SRS 8.3, NFR-08): Production, Oil batch and Leftover screens get a tablet/phone layout with 48 px touch targets, a big number stepper and a one-screen flow. Target: record a production in under 1 minute.
- **Quantity inputs** show the unit chip and the converted base quantity live (for example "2 dozen = 24 pcs").
- **Format helpers:** `৳` BDT, `DD/MM/YYYY`, Asia/Dhaka.
- Drop the accounting, bank, loan and customer-ledger screens. They are out of scope (SRS 1.2: no POS, ledgers, payroll or supplier payments).

**Sidebar (SRS 8.3 main screens):**
Dashboard · Purchases · Stock (Live, Daily sheet, Damage, Count, Opening) · Recipes · Production · Oil Batches · Leftovers · Finished Stock · Sales Import (Runs, Mapping, Manual) · Reports · Approvals inbox · Setup (Branch/Store/Kitchen, Sections, Units, Categories, Materials, Suppliers, Food items, Extra costs, Leftover actions, Reasons, Settings) · Users & Roles · Audit Log

> Note: INV-KINPOWER has `server/.env` and `client/.env.production` committed to a public GitHub repo. Rotate any secrets in them, remove the files from the repo, and do not copy them into this project.

---

## 4. Data model (Prisma, from SRS §7)

- Every transaction table has `branchId, storeId, kitchenId, status, createdById, createdAt, approvedById, approvedAt`. Release 1 seeds one of each (FR-SET-01, NFR-09).
- **Master data:** Branch, Store, Kitchen, Section, Unit(dimension, baseUnit, factor), MaterialCategory, ItemCategory, Material, Supplier, FoodItem, ExtraCostType, LeftoverAction, AdjustmentReason, Setting.
- **Stock:** Purchase/PurchaseLine/PurchaseCharge, StockLot, StockLedger, Adjustment, OpeningStock.
- **Production:** Recipe/RecipeVersion/RecipeLine, Production/ProductionLine/ProductionLotUse, ProductionExtraCost.
- **Oil:** OilBatch/OilBatchIssue/OilBatchLink.
- **Finished goods:** FinishedLot/FinishedLedger, Leftover.
- **Sales:** SalesImportRun, SalesLine (unique `source+externalSaleId+lineNo`, or a CSV hash key), ItemMapping, ColumnMapping.
- **System:** User, Role, Permission(module, action), Notification, NotificationRule, StockAlert, AuditLog (append-only, enforced by a DB trigger, NFR-12).
- `ProductionLotUse` / `FinishedLotUse` record **which lot gave how much at what cost**. That makes reversal (FR-PRD-10, FR-LFT-05) and audits exact.
- Soft-delete is `active=false` only (FR-SET-13).

---

## 5. Domain engine (`packages/domain`), built first and fully tested

| Function                                                 | Rule             | Acceptance test                |
| -------------------------------------------------------- | ---------------- | ------------------------------ |
| `convertQty(qty, fromUnit, toUnit, material?)`           | BR-01/02         | unit tests                     |
| `landedCosts(lines, charges)`                            | §5.2             | AT-02 (৳60 / ৳40)              |
| `consumeFifo(lots, qty)` → allocations                   | BR-03, FR-STK-07 | AT-01 (৳950, 5 kg left at ৳70) |
| `productionCost(parts, actualOutput)`                    | BR-04, FR-CST-01 | AT-07 (÷38, yield 95%)         |
| `allocateOilBatch(B, links, method)`                     | §5.4, BR-05/06   | AT-05, AT-06                   |
| `extraCost(type, ctx)` / `spreadMonthly(M, productions)` | BR-07/08         | unit tests                     |
| `margin(net, cogs)`                                      | BR-09/10         | unit tests                     |
| `detectRecipeCycle(graph)`                               | FR-RCP-06        | unit tests                     |
| `alertTransition(prev, qty, limit)`                      | FR-STK-08        | AT-08                          |
| `saleDedupKey(line)`                                     | FR-SAL-05        | AT-09                          |

The API's `StockService.post(movements)` is the **only** code that writes lots and ledgers. It runs inside one Prisma transaction with `FOR UPDATE` on the affected lots (NFR-03/04).

---

## 6. Generic approval workflow

One `approval` module serves purchases, production, oil batches, damage/counts and large leftovers: `Draft → Submitted → Approved | Rejected → (Reversed)`.

- Only the creator edits a Draft. The approver must not be the creator (Admin excepted).
- Stock moves **only** inside the `approve` handler.
- Every state change writes to the audit log and sends a notification.
- The UI gets one shared **Approvals inbox** plus an approve/reject drawer.

---

## 7. Delivery phases (one sprint ≈ 1 week)

| #   | Phase                         | Scope (SRS IDs)                                                                                                                                                       | Done when                                                      |
| --- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 0   | **Foundation**                | Turborepo + pnpm, `config`, CI (lint/typecheck/test/build), Docker Compose Postgres, `CLAUDE.md`, ADR-001 (Postgres), `ui` package with tokens and ShellLayout ported | `pnpm dev` runs web+api; CI green                              |
| 1   | **Domain engine**             | `packages/domain` + `contracts` (§5)                                                                                                                                  | AT-01, 02, 05, 06, 07 pass as unit tests                       |
| 2   | **Auth, users, roles, audit** | FR-USR-01…07, FR-AUD-01/02, permission middleware, seeded roles (4.12), login page                                                                                    | AT-12 passes; lockout works                                    |
| 3   | **Setup / master data**       | FR-SET-01…13, Excel import/export with templates                                                                                                                      | Admin can set up everything from screens                       |
| 4   | **Purchase & stock**          | FR-PUR-01…07, FR-STK-01…08, approvals inbox, price history, alerts + bell (FR-NTF-01)                                                                                 | AT-01, 02, 03, 08 pass end-to-end                              |
| 5   | **Recipes & production**      | FR-RCP-01…07, FR-PRD-01…10, kitchen tablet mode, finished stock FR-FGS-01…04                                                                                          | AT-04, 07 pass; production entry takes under 1 min             |
| 6   | **Oil batches & leftovers**   | FR-OIL-01…07, FR-LFT-01…06, provisional→final cost (FR-CST-02)                                                                                                        | AT-05, 06, 11 pass end-to-end                                  |
| 7   | **Costing**                   | FR-CST-01…05, month-end spreading job in worker                                                                                                                       | Cost breakdown screen matches the PRD burger example           |
| 8   | **Sales integration**         | FR-SAL-01…09: CSV/xlsx preview + validate, manual entry, mapping queue, API adapter interface + mock adapter, hourly sync job                                         | AT-09, 10 pass                                                 |
| 9   | **Dashboard & reports**       | FR-DSH-01…05, FR-RPT-01…08, `reports` package (Excel + A4 PDF)                                                                                                        | All charts filter by date/branch/kitchen/section; exports work |
| 10  | **Hardening & go-live**       | NFR-01/02 load test (12 months of seed data, 5,000-row CSV in under 60 s), backups + restore drill, security review, Playwright AT-01…12, user manual, UAT            | Client sign-off                                                |

Phases 3 and 2 can run in parallel after Phase 1. Phase 8's CSV path can start as soon as Phase 5 exists. The real API adapter waits on the client's API docs.

---

## 8. Open items to chase with the client (PRD §3, SRS §10.2)

1. Sales app name, API docs and test credentials, **or a sample CSV export**. This blocks the real adapter only.
2. Number of users per role.
3. Logo (text "Just Baked" placeholder until then).
4. Start date and go-live target.
5. Hosting (client server or our cloud) and domain.

---

## 9. First commands (Phase 0)

```powershell
pnpm dlx create-turbo@latest . --package-manager pnpm
```

Then remove the starter apps, scaffold `apps/web` (Vite React TS), `apps/api`, `apps/worker`, and `packages/{contracts,domain,db,ui,reports,config}`, add `docker-compose.yml` with Postgres 16, and write `CLAUDE.md`.
