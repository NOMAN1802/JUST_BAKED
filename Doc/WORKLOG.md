# Just Baked: Work Log

A running record of what has been built, where it stands, and how to pick up again.
The plan is in [PROJECT_PLAN.md](PROJECT_PLAN.md) and the working rules are in [../CLAUDE.md](../CLAUDE.md).

---

## Where we are (8 Dec 2026)

**All build work is done and on `main`, pushed to GitHub (`origin`, `main` at `b1a47d2`).** Phases 0–9 are complete (Phase 9 = `d8fb0b2`). Phase 10 delivered:

- the NFR-01/02 load test and speed fixes (`cf06972`)
- the NFR-05 security review (`950c943`)
- NFR-07 backups and the restore drill (`c9c9f23`)
- Playwright browser tests for AT-01…12 (`a65ff82`)
- the production Docker Compose stack (`c71e5d0`)
- the user manual (`Doc/USER_MANUAL.md`) and the Costing access fix (`40b4bd1`)
- the UAT checklist (`Doc/UAT_CHECKLIST.md`, `3190843`). Its full sequence passed once on one database.
- the optional purchase attachment, the last part of FR-PUR-01 (`365aa6b`)
- the tomato red theme with dark mode and dashboard sparklines. This changes the look only (`a92af35`, `062b822`).
- the illustrated user guide PDF and the workflow video generator (`b1a47d2`). The MP4 is git-ignored and goes to the client directly.

The CI workflow was removed at the owner's request, so run `pnpm check` locally before pushing.

**Live on Vercel (8 Dec 2026):** https://justbaked.vercel.app, with Neon Postgres (project `lively-thunder-26188400`, Singapore) and the first Admin `admin` seeded. How it works and its limits: `Doc/DEPLOY_VERCEL.md`. The Docker Compose stack still serves the client's own server.

**What is left waits on the client:**

1. **UAT.** The client runs the UAT checklist on justbaked.vercel.app (or a UAT server) and signs it off.
2. **Go-live.** This needs the client's server and domain. Then follow `Doc/DEPLOY.md` and run `pnpm db:restore-drill` first.
3. **Sales app.** The real `SalesAdapter` needs the client's API docs or a sample CSV.
4. **Backups.** Agree with the client where the off-site copies go.

| Phase | What                                                                                              | Commit    | Status         |
| ----- | ------------------------------------------------------------------------------------------------- | --------- | -------------- |
| 0     | Foundation: Turborepo, CI, Docker Postgres, CLAUDE.md                                             | `2b5715a` | ✅             |
| 1     | Domain engine: FIFO, landed cost, oil allocation, margin… (AT-01/02/05/06/07/08/09 as unit tests) | `2b5715a` | ✅             |
| 2     | Auth, users, roles, audit log (AT-12)                                                             | `2b5715a` | ✅             |
| 3     | Setup and master data, Excel import/export, settings                                              | `7616a14` | ✅             |
| 4     | Purchases, FIFO stock, approvals, alerts, notifications (AT-01/02/03/08 end to end)               | `b793e75` | ✅             |
| 5     | Recipes, production, finished stock (AT-01/03/04/07 end to end)                                   | `6336c6e` | ✅             |
| 6     | Oil batches, leftovers, material returns (AT-05/06/11 end to end)                                 | `844f44a` | ✅             |
| 7     | Costing: month-end spreading, breakdown, variance (PRD burger example end to end)                 | `f10717c` | ✅             |
| 8     | Sales integration: file/manual/API import, mapping, COGS, margin (AT-09/10 end to end)            | `30ac8e7` | ✅             |
| 9     | Dashboard and reports: 15 reports with Excel/A4 PDF, Admin dashboard (AT-12 end to end)           | `d8fb0b2` | ✅             |
| 10    | Hardening and go-live: load test, security, backups, Playwright, prod compose, manual, guide      | `b1a47d2` | 🔄 UAT/go-live |

**Checks:** `pnpm check` is green (28/28 tasks). `pnpm e2e` passes: 10 browser tests covering AT-01…12, in about 2 minutes. Tests: 64 domain, 135 API integration, 3 reports, 3 UI (5 Dec 2026, with the purchase attachment). Phases 5–9 were checked in the browser.

---

## How to start again

```powershell
# 1. Start Docker Desktop, then the database
pnpm db:up

# 2. Run everything (web :5173, api :5000, worker)
pnpm dev
```

- Sign in at http://localhost:5173 as `admin`, with the `SEED_ADMIN_PASSWORD` from your local `.env`.
- After pulling schema changes, run `pnpm db:migrate`; after changing the seed, run `pnpm db:seed`.
- Before calling any work done, run `pnpm check` (lint, typecheck, tests, build). The API tests need Postgres running.

**Data already in the dev database** (from manual testing, safe to keep):

- Material FLOUR (kg, limit 25 kg, usual price ৳60).
- Supplier "Rahman Traders".
- PUR-000001: 20 kg Flour at ৳70 + ৳50 transport, approved. Price tag P-000001 at ৳72.5/kg.
- Damage DMG-000001: 2 kg Flour, approved. That leaves 18 kg, so there's an active low-stock alert.
- An inactive kitchen-staff user "testcook" from the Phase 2 checks.
- Phase 5 checks:
  - Item category "Cakes", food item CAKE-SP "Sponge cake" (pc, Bakery, limit 5) and extra cost "Gas" (৳20 per batch).
  - The Sponge cake recipe v1: 1500 g flour plus Gas, one batch makes 20.
  - PRD-000001: 2 batches, 38 pc, 3.2 kg flour, approved. Cost ৳272 (৳7.1579/pc), finished lot F-000001. That leaves 14.8 kg of flour.
  - PRD-000002: rejected, after a test of the shortage block.
- Phase 6 checks:
  - Material OIL-SOY "Soybean oil" (reusable, limit 2 kg), with 10 kg bought at ৳200.
  - Food item CHK-FRY "Chicken fry" (pc, 0.2 kg each), recipe v1: 0.5 kg flour plus 0.3 kg oil from an oil batch, one batch makes 20.
  - OIL-000001: 8 kg, closed with 6 kg carried into OIL-000002, which is still open. B = ৳400, all of it shared to PRD-000003.
  - PRD-000003: 20 Chicken fry, final cost ৳436.25 (৳21.8125/pc).
  - LFT-000001: 3 Sponge cakes as waste, ৳21.47.
- Phase 7 checks: extra cost type "Rent", a monthly amount of ৳3,000 for Restaurant. It has not been spread for any month yet.
- Phase 8 checks:
  - SIR-000001 (till-test.csv): 5 Chicken fry for ৳500 imported (COGS ৳109.06), CAKE-OLD mapped to Sponge cake (2 for ৳300), and 1 bad row kept.
  - SIR-000002: the same file again, with both lines skipped as duplicates.

---

## What each phase delivered

### Phase 0: Foundation

- Monorepo layout:
  - Apps: `apps/web` (React 19, Vite 8, Tailwind 4, RTK Query), `apps/api` (Express 5), `apps/worker`.
  - Packages: `contracts`, `domain`, `db` (Prisma 7 + Postgres 16), `ui`, `config`.
- CI in `.github/workflows/ci.yml`, running against a Postgres service. (Removed on 3 Dec 2026 at the owner's request: GitHub runs no checks. Run `pnpm check`, and `pnpm e2e` when screens change, before pushing.)
- ADR-001: PostgreSQL instead of MongoDB, for row locks, exact decimals and ledgers.

### Phase 1: Domain engine (`packages/domain`)

- Pure functions for every SRS section 5 rule, all using decimal.js:
  - unit conversion, FIFO, landed cost
  - production cost, oil batch close and allocation
  - extra costs and monthly spreading
  - margin, recipe cycle check, stock alerts, sales de-duplication keys
- `src/acceptance.test.ts` holds AT-01, 02, 05, 06, 07, 08, 09 and the PRD burger example.

### Phase 2: Auth, users, roles, audit

- **Sessions:** a 15-minute JWT access token plus a rotating httpOnly refresh cookie. The session is checked on every request, and it ends after 30 idle minutes (a setting).
- **Lockout:** 5 failed logins lock the account for 15 minutes. The Admin can reset a password or unlock an account.
- **Roles:** four built-in roles with the SRS 4.12 matrix, plus custom roles. The Admin role can't be changed, and the last active Admin can't be removed.
- **Audit log:** a database trigger blocks UPDATE and DELETE on it.
- **Web:** login page, session restore on reload, a sidebar that hides what the role can't use, and the Users, Roles and Audit log screens.

### Phase 3: Setup and master data

- 13 master lists run on one generic stack (see CLAUDE.md, "Adding or changing a master list").
- Records are switched off rather than deleted, and a delete is refused if anything uses the record (FR-SET-13).
- Every list has an Excel template, export and import with a preview and row-level errors (FR-SET-12).
- Settings page: company name and logo, security, oil, variance, approval limits and back-dating.
- **Bug fixed:** zod's `.partial()` keeps default values, so a role rename wiped its permissions. Updates now use `partialWithoutDefaults`.

### Phase 4: Purchases, stock, approvals, notifications

- **Stock service:** `stock.service.ts` is the only code that writes lots, the ledger and current stock. It locks the stock row with `FOR UPDATE`.
- **Purchases:** draft → submit → approve or reject → reverse (Admin, only while unused).
  - Purchase units convert to the base unit; extra charges go into landed cost.
  - Prices more than 10% off the last price are flagged.
  - Price history shows last, lowest, highest and average.
- **Stock:**
  - Damage and stock counts, approved by the Manager.
  - Opening stock: entered once, Admin corrections, lock/unlock.
  - Live stock, lots, ledger, and the daily stock sheet.
- **Alerts and notifications:** low and out-of-stock alerts are raised once and resolve automatically. The notification bell routes by role (FR-NTF-02). There's an approvals inbox, and the dashboard shows stock value and warnings.
- **Numbers:** gapless numbering, e.g. PUR-000001, DMG-000001, CNT-000001, and lots P-/O-/A-.

---

### Phase 5: Recipes, production, finished stock

- **Recipes (FR-RCP):** one recipe per food item, with batch size, expected output, ingredients (raw materials or prepared items) and default extra costs.
  - Each line is converted to the ingredient's base unit when saved (`baseQty`); prepared items use their weight per piece for pieces ↔ kg.
  - Versions: editing a recipe that any production uses (drafts included) saves the next version and makes it active; an unused version is changed in place. A partial unique index keeps one active version per recipe. Older versions can be made active again.
  - Circular recipes are blocked (`findRecipeCycle`), recipes can be copied to another item, and recipes are switched off, never deleted.
  - Estimated cost (FR-RCP-05) comes from today's FIFO lots. Anything stock can't cover is priced at the latest lot cost, else the usual price. Prepared items use their finished lots, else their own recipe's estimate.
- **Production (FR-PRD):** draft → submitted → approved or rejected → reversed (Admin only).
  - Lines come from the recipe version × batches. Staff change actual quantities in base units, and more than 5% off plan needs a reason.
  - Actual output can be left empty in a draft but is required to submit.
  - On approval, all ingredient stock rows are locked and checked first. Any shortage is returned as 422 `INSUFFICIENT_STOCK` with `details.shortages`, and nothing moves (AT-04).
  - Approval then consumes FIFO, records each lot used (`ProductionLotUse`), works out the cost in parts and adds a finished lot (F-000001) at the unit cost (AT-07).
  - Reversal returns every lot used and removes the output; it is blocked once any of the output is used.
- **Finished stock (FR-FGS):** finished lots, ledger and stock per item and store, in `stock/finished.service.ts` (same locking rules as materials).
  - Screens: live stock with a lots and movements drawer, and the daily sheet.
  - Food items with a low-stock limit raise alerts, which show on the dashboard.
- **Kitchen mode:** a one-screen production entry with 48 px steppers and item buttons. `/production/options` gives kitchen staff the lookups they need without master-data access. Kitchen staff only see their own kitchen's productions (404 otherwise), and approvers with a kitchen limit only see theirs.
- Productions show in the approvals inbox.

### Phase 6: Oil batches, leftovers, material returns

- **Oil batches (FR-OIL):**
  - Draft → submitted → open, when the Manager approves and the oil is issued FIFO (`oil_batch_issue`) → closing → closed.
  - Top-ups are requests the Manager approves; each one is another FIFO issue added to the batch cost.
  - Closing records the oil left and what happens to it:
    - Carry forward (BR-05) makes a new open batch at the same cost per kg.
    - Return to stock makes an R- lot at the batch cost.
    - Throwing oil away waits for the Manager (zero-waste policy), and the discarded value stays in B.
  - B is split by output weight (kg from the item's weight per unit, or its weight unit) or by staff estimate (shares must total 100%). Rounding goes to the last production (BR-06).
  - Closing is blocked while a top-up or a production that names the batch is still pending.
  - The dashboard lists batches open longer than the reminder setting (FR-OIL-07).
- **Production and oil:**
  - A production with oil-batch lines must name an open batch of that oil before it can be submitted. It is linked to the batch (`OilBatchLink`) when approved.
  - When the batch closes, the production gets its oil share and becomes final, and the rest of its output lot is revalued (`revalueFinishedLot`, a `cost_adjustment` row in the finished ledger).
  - Reversal is blocked once the batch has closed.
- **Leftovers (FR-LFT):**
  - "Keep" moves nothing.
  - Waste and staff meal leave finished stock FIFO at cost.
  - "Turn into another item" moves the same total cost into a prepared item (for example cake → crumbs).
  - Entries above `leftover.approvalValue` wait for the Manager.
  - The list page shows the cost per action for a period (the waste cost for AT-11).
- **Material returns (FR-LFT-05):** unused material from an approved production goes back to the exact lots it came from, last lot first (`returnToLots`, a `return` row in the ledger). The production's material cost, percent extras and unit cost drop, and its output is revalued.
- **Kitchen lookups:** `/oil-batches/options` and `/leftovers/options` serve kitchen staff, who have no master-data access.
- **Approvals inbox:** now also lists oil batches, top-ups, discard requests and leftovers.

### Phase 7: Costing

- **Month-end spreading (FR-CST-03, BR-08):**
  - Each monthly-amount extra cost type is spread once per month (`MonthlySpread`, unique per month and type). It goes over that month's approved productions in the type's sections (all sections if none are set), in proportion to material cost, with rounding to the last production.
  - Each share is a `monthly_spread` extra cost on the production. The production is re-costed with `recostProduction`, which keeps spread shares as they are, and its remaining output is revalued.
  - A month can only be spread after it has ended. If a month has no productions to carry an amount, it is recorded as unallocated.
  - The Admin runs it from Costing → Month end (`settings:edit`) and can enter the real amount.
  - The worker calls `POST /api/v1/internal/month-end` at 00:30 Dhaka time on the 1st, plus once at startup to catch up. It sends the `x-worker-token` header, checked against `WORKER_TOKEN`; scheduled jobs are off if that is unset.
  - Until a month is spread, the breakdown shows an estimate at the previous month's rate (amount ÷ material cost). The estimate is not part of the total.
- **Cost breakdown (FR-CST-04, PRD Part D):** `GET /costing/breakdown` groups by item, section, kitchen, day or month. It shows:
  - purchase price and purchase charges, taken from the lots used (purchase line base price against landed cost)
  - materials, prepared items, oil share and extra costs (including monthly)
  - total and unit cost (per item)
  - waste and staff meal (BR-11)

  Sales and margin are left empty for Phase 8.

- **Variance (FR-CST-05):** approval stores `estimatedCost`, the recipe estimate at today's FIFO cost × batches, before stock moves. `GET /costing/variance` lists actual against estimate and output against plan, biggest gaps first. Productions approved before Phase 7 have no estimate.
- **Access:** Costing screens need `reports:view` (Admin, Manager, Store keeper); kitchen staff cannot see them.

### Phase 8: Sales integration

- **File import (FR-SAL-02, SRS 8.2):**
  - CSV or .xlsx files arrive as base64 JSON (the API body limit is 10 MB).
  - Columns match the SRS names in any case, or a saved column map (`ColumnMapping`, "Save this column map as").
  - The preview shows every row as new, needs mapping, already imported or error. If required columns are missing, it returns the headers so the screen can ask for the matching.
  - The import saves the valid rows. Invalid rows are kept on the run (`errorRows`) and can be downloaded as CSV (FR-SAL-09).
  - Row rules are in the domain (`parseSaleRow`): DD/MM/YYYY dates, ৳ and thousands separators accepted, and returns must be negative in both quantity and amount.
- **Duplicates (FR-SAL-05, AT-09):** each line has a unique `dedupKey`.
  - A CSV line with a receipt and a line number is keyed like an API sale (source, receipt, line). Without them, the key is date, item, quantity, amount and receipt.
  - API cancellations and returns are keyed `saleId#status`, so they don't collide with the original sale.
  - Manual lines are never treated as duplicates.
- **Mapping (FR-SAL-04, AT-10):**
  - An exact food-item code match maps automatically. Anything else is stored with status `pending_mapping` under a key (`CODE:…`, or `NAME:…` when there is no code), and an `unmapped_items` notification goes out.
  - Creating a mapping posts every waiting line and updates the counts on their runs.
- **Stock and COGS (FR-SAL-07/08, BR-09/10):**
  - Posting takes finished stock FIFO (`consumeFinished` with `allowShortage`, ledger type `sale`).
  - A shortage is imported, flagged (`shortageQty`) and priced at the latest finished-lot cost; stock never goes below zero.
  - A negative line (return or cancellation) comes back as a new `return` lot at the latest cost.
  - The cost breakdown now fills sales, COGS, margin and margin %.
- **Manual entry (FR-SAL-03):** a day's sales per item. They post the same way, in a `manual` run.
- **API sync (FR-SAL-01, SRS 8.1):**
  - The `SalesAdapter` interface (`sales.adapter.ts`) has no adapter set until the client's API documentation arrives, so "Sync now" says the connection isn't set up yet.
  - A sync fetches since the last successful sync minus 15 minutes, retries 3 times with back-off, and on failure marks the run failed and sends an `import_failed` alert.
  - The worker asks `POST /internal/sales-sync` every 5 minutes; the API syncs only when `sales.syncMinutes` (a new setting, default 60) has passed.
- **Kitchen on sales lines:** sales get the branch's first kitchen until sales carry an outlet-to-kitchen link (more branches later).

### Phase 9: Dashboard and reports

- **`packages/reports`:** a new package (exceljs and pdfkit; the API may import it) that turns a finished table into an Excel file or an A4 PDF (SRS 8.4).
  - Each file has the company name and logo (PNG or JPEG), title, the filters used, a header row repeated on every page, totals, and "Printed … · Page x of y".
  - PDFs switch to landscape above six columns.
  - Built-in PDF fonts have no ৳ glyph, so PDF money headers say BDT; Excel uses ৳.
  - Column kinds are text, qty, money (2 decimals), rate (per-unit prices and costs, 4 decimals), pct, date and int.
- **Reports (FR-RPT-01…08):** 15 reports in `modules/reports/reports.catalog.ts`.
  - Purchase: purchases, price variance.
  - Stock: value, daily sheet, ledger, adjustments, low-stock history.
  - Production: production, planned vs actual ingredients, recipe cost variance, oil batches, finished-food daily sheet, leftovers and waste.
  - Costing: cost breakdown.
  - Sales: sales and margin.

  Every report takes date, branch, kitchen and section filters, plus group-by where it applies. `GET /reports/:key` returns JSON and `/reports/:key/export?format=xlsx|pdf` returns the file. Reports reuse the costing, daily-sheet and variance services rather than recomputing.

- **Report access (SRS 4.12):** checked by category in `canSeeCategory`.
  - Admin: all. Manager: stock and production. Store keeper: stock. Kitchen staff: none (AT-12).
  - Custom roles see a category when they hold its module's view permission.
- **Dashboard (FR-DSH-01…04):** `GET /reports/dashboard`, filtered by date, branch, kitchen and section.
  - Cards for the period and today: purchases, production cost, sales, gross margin and %, stock value (materials plus finished food), waste.
  - A daily series of sales, production cost and margin, and of waste and staff meals.
  - Purchases by category and by supplier, production cost by section, items by margin.
  - The price trend of a chosen material, from the existing price history.
  - Alerts: stock, pending approvals, unmapped sales and old oil batches.
- **Charts:** Recharts, using the dataviz skill's validated categorical slots 1–3 (blue, orange, aqua; all checks pass).
  - Orange and aqua are under 3:1 contrast on white, so every multi-series chart has a legend, a tooltip, and a table view for the trend chart.
  - Single-series bars are labelled directly and need no legend.
- **Role dashboard (FR-DSH-05):** users with `dashboard:view` get the Admin dashboard; everyone else gets the earlier role dashboard (alerts, approvals, today's stock).
  - Note for the client: the seed gives the Manager `dashboard:view`, while SRS 4.12 lists the Admin dashboard as Admin-only. The Admin can remove it from the Manager role under Roles if wanted.

### Phase 10 (in progress): Load test (NFR-01/02)

- **`pnpm --filter @jb/api perf`** builds a separate database, `justbaked_load`, and times the API in process. Add `--reuse` to measure again without rebuilding, and `--only=dashboard,csv` to run some checks only.
  - The data covers 12 months: 1,000 materials, 1,000 food items (300 sold), 3,650 purchases (29,200 lines), 14,600 productions, 365,000 sales lines, about 3,600 leftovers, plus ledgers and audit rows. It's written in bulk (about 18 minutes) and isn't reconciled; it's for timing only.
  - The run checks the dashboard (12 months and 30 days), 24 list and form screens, every report over 30 days and 12 months, two bursts of 30 users at once, and a 5,000-row CSV preview and import. It exits 1 if any target is missed.
- **First run:** 49/62 within target. The dashboard took 52–62 s over 12 months and 5 s over 30 days. The cost breakdown and sales-margin reports took 42–46 s. The CSV import took 224 s.
- **Fixes:**
  - The **cost breakdown** (`costBreakdown`) sums each part per group in Postgres instead of loading every production, lot use and sales line. Only the labels and the monthly estimate (by month and section) are worked out in code.
  - The **dashboard** charts and daily series are SQL aggregates too.
  - The **daily sheets** (materials and finished food) take opening and closing from current stock less the movements dated on or after the day. They no longer add up the whole ledger. Back-dated entries (BR-15) still count on their own date. New `(storeId, txnDate)` indexes on both ledgers support this (migration `20261203100000_ledger_store_date_index`).
  - The detail reports (purchases, production, planned vs actual ingredients, stock ledger) run one joined SQL query each. The cost variance selects only the columns it shows.
  - The **sales import** posts per item. `consumeFinishedMany` (in `finished.service.ts`) takes one item's lines in file order with one lock, one lot read and one bulk ledger write, then all sales lines are written in bulk. Returns still go back as a lot at their place in the file. A new test checks FIFO across lots with a return in between.
- **Last run: 62/62 within target.**

  | Check                                      | Result      |
  | ------------------------------------------ | ----------- |
  | Dashboard, 12 months                       | 0.7–0.9 s   |
  | Dashboard, 30 days                         | 0.2 s       |
  | Slowest list screen (production options)   | 0.6 s       |
  | Slowest 12-month report (production-usage) | about 1.1 s |
  | 30 users at once                           | 0.9–1.3 s   |
  | 5,000-row CSV import                       | 10–28 s     |

  Timings on this laptop swing up to 2× between runs, because Postgres runs in Docker on the same machine.

- **Behaviour change:** in a sales import, a finished item's low-stock alert is checked once, on the final balance, not after every line.

### Phase 10 (in progress): Security review (NFR-05, FR-USR-04/06, FR-AUD-01)

- **Checked and fine:**
  - Every route under `/api/v1` is behind `authenticate` and `authorize`, except health, login, refresh and the worker's `/internal` routes, which need the worker token (compared in constant time).
  - Raw SQL is parameterised. `Prisma.raw` only takes column names fixed in code.
  - Access tokens are HS256 only, with an issuer. Sessions are checked in the database on every request, refresh tokens rotate, and changing or resetting a password ends the other sessions.
  - Passwords use bcrypt. A wrong password and an unknown user take the same time and get the same message.
  - The refresh cookie is httpOnly, sameSite strict, limited to `/api/v1/auth` and secure in production.
  - Helmet is on (HSTS and the other security headers), CORS allows only the listed origins, and a 500 never shows internals.
  - The web keeps the access token in memory, not in localStorage. A logo SVG is only shown through `<img>`, and PDFs embed only PNG or JPEG.
  - No secrets are tracked in git.
  - `pnpm audit --prod` reports one moderate advisory: `uuid` < 11.1.1, through exceljs. It only affects v3/v5/v6 called with a `buf` argument; exceljs uses v4, so it can't be reached. Recheck when exceljs updates.
- **Fixed:**
  - **Lockout race (FR-USR-06):** parallel wrong passwords each read the same failed-login count, so many guesses got through before the lock. Each attempt now claims a try with an atomic increment, and only while the account isn't locked. A test fires 12 at once: 4 fail, 8 are locked out.
  - **Login flooding:** more than 20 failed logins from one IP in 15 minutes now get 429 for the rest of the window (`middlewares/rateLimit.ts`, in memory, counts only failures).
  - **Input sizes:**
    - Login fields have a maximum length.
    - New passwords may be at most 72 bytes, because bcrypt ignores anything after that.
    - JSON bodies are limited to 1 MB, except sales file imports (10 MB). An oversized body gets 413 instead of 500.
  - **`TRUST_PROXY=false` turned proxy trust on**, because `z.coerce.boolean` reads any non-empty string as true. Only `true` or `1` turn it on now. Otherwise a client could fake its IP in the audit log and the rate limit.
  - **Kitchen scope (FR-USR-04):** reports, the dashboard, the cost breakdown and the cost variance now force a kitchen-restricted user's own kitchen, whatever the query asks for. The built-in roles were already safe; this covers custom roles with report access. The cost variance gained a `kitchenId` filter.
  - **Oil approvals:** the decision in the URL must be `approve` or `reject`. Before, any other word counted as a reject.
  - **CSV formula injection:** cells in the sales error file that start with `=`, `+`, `-`, `@`, tab or CR get a leading `'`.
- **Left as is:**
  - A locked account answers 423 while an unknown user answers 401, which shows the account exists. FR-USR-06 asks for a clear "locked" message, and the IP limit caps how many names can be tried.
  - An xlsx upload could be a zip bomb, but only a signed-in user with import rights can send one, and the 10 MB limit applies first.
  - "API keys encrypted at rest" applies once the real `SalesAdapter` stores the sales app's key. It must be encrypted then.
  - HTTPS ends at nginx in the production Compose file (next step). Set `TRUST_PROXY=true` and `NODE_ENV=production` there.

### Phase 10 (in progress): Backups and restore drill (NFR-07)

- **Operator guide: `Doc/BACKUP_RESTORE.md`.** Scripts are in `ops/backup/` (POSIX `sh`, run in the `postgres:16-alpine` image).
- **Daily backup:** a `backup` compose service (profile `backup`) runs one backup a day at 02:00 Dhaka. It catches up after downtime, retries a failed run an hour later, and deletes backups older than 30 days only after a good one. Its health check fails when the last backup is more than 26 hours old.
- **Proof of each backup:** besides the `.dump`, each backup writes a `.manifest` (each table's rows and a checksum of its rows) from the **same snapshot**, and a `.sha256`. A restore checks the checksum first, then recomputes the manifest, and fails on any difference.
- **Commands:**
  - `pnpm db:backup`
  - `pnpm db:restore-drill`: restore the newest backup into a scratch database, verify it, log the result in `backups/drills.log`, drop the copy.
  - `pnpm db:restore <file|latest> <db>`: refuses the live database without `ALLOW_LIVE=1`, and an existing one without `FORCE=1`.
- **Drill results:**
  - Dev database: backup 3 s, restore and verify 4 s.
  - 12-month load database (1.1 million rows, 74 MB dump): backup 23 s while another session wrote every 20 ms; restore and verify 18 s, exact match.
  - Refused as they should be: a damaged file, a manifest mismatch, the live database, an existing target without `FORCE=1`, a bad database name.
  - A one-character change in one row was caught.
  - Retention, start-up catch-up and the health check were tested.
- **`docker-compose.yml` now pins `name: just_baked`**, so a worktree uses the same Postgres container and volume as the main checkout. `pnpm db:up` from a worktree no longer creates an empty database. An orphan volume from before, `log-review-416a2c_pgdata`, can be deleted by hand.
- **Still to do at go-live:** copy `./backups` off the server every day (the client must say where), keep the production DB password out of the compose file, and run the drill on the production server.

### Phase 10 (in progress): Browser acceptance tests (SRS 10.1, AT-01…12)

- **New package `apps/e2e` (`@jb/e2e`), Playwright 1.65.** Run it with `pnpm e2e` (Postgres must be up). Use `pnpm --filter @jb/e2e e2e:ui` to watch the tests run.
- **Its own stack:**
  - Database `justbaked_e2e`, created and migrated by the global setup. Set `DATABASE_URL_E2E` to change it.
  - API on :5100 and Vite on :5174, so `pnpm dev` and the dev database are never touched.
  - It uses the installed Google Chrome (`channel: 'chrome'`), so there is no browser download.
- **How a test works:**
  - Each test empties the database, reseeds reference data and creates four users: `admin`, `boss` (Manager), `store` (Store Keeper) and `cook` (Kitchen Staff, with a kitchen). Tests run one at a time.
  - Master data is written straight to the database (`src/scenario.ts`). Earlier documents go through the REST API, so they pass the real rules.
  - The step under test is done on screen, and the result is checked on screen. Each role gets its own browser session (`signIn(user)`).
- **Coverage:**
  - `production.spec.ts`: AT-01, AT-03 and AT-07 in one test, and AT-04.
  - `purchases.spec.ts`: AT-02.
  - `oil.spec.ts`: AT-05 and AT-06.
  - `alerts.spec.ts`: AT-08.
  - `sales.spec.ts`: AT-09 and AT-10.
  - `leftovers.spec.ts`: AT-11.
  - `access.spec.ts`: AT-12.
  - All 10 tests passed on the first full run. They found no app bugs, only locator fixes in the tests.
- **CI:** an `e2e` job was added to CI; it went when the CI workflow was removed (3 Dec 2026). Run `pnpm e2e` locally when screens change.
- **Small changes elsewhere:**
  - `apps/web/vite.config.ts` reads `API_PROXY_TARGET`; the default is still :5000.
  - `playwright-report/` and `test-results/` are git- and prettier-ignored.
  - `apps/api/test/oil.test.ts` and this log were reformatted, because `pnpm format:check` had flagged them.

### Phase 10 (in progress): Production Docker Compose (NFR-05/06/07)

- **Operator guide: `Doc/DEPLOY.md`.** It covers the server, settings, first start, the first Admin, certificates, updates, rollback, backups and everyday checks.
- **Files:**
  - `Dockerfile` (multi-stage: `api`, `worker`, `web`, `tools`) and `.dockerignore`.
  - `docker-compose.prod.yml` (project `justbaked_prod`).
  - `.env.production.example`.
  - `ops/nginx/` (config template, security headers, start-up scripts).
  - `pnpm prod …` is a shortcut for `docker compose --env-file .env.production -f docker-compose.prod.yml …`.
- **Services:**
  - `postgres`: no port published outside Docker.
  - `migrate`: `prisma migrate deploy`; the API waits for it to succeed.
  - `api` and `worker`, each with `init: true` so stop signals reach Node.
  - `web`: nginx serving HTTPS and proxying `/api`.
  - `backup`: the NFR-07 schedule.
  - `certbot`: optional, under the `letsencrypt` profile.
  - All of them restart unless stopped, and logs are capped at 5 × 10 MB.
- **HTTPS (NFR-05):**
  - Port 80 only serves `/healthz`, Let's Encrypt challenges and a redirect.
  - The certificate is Let's Encrypt, your own files in `ops/nginx/certs/`, or a self-signed fallback for a first start or UAT.
  - TLS 1.2/1.3 and HTTP/2.
  - Headers: HSTS, a CSP that allows only Google Fonts as an outside source, X-Frame-Options DENY, nosniff.
  - Hashed assets are cached for a year; `index.html` is never cached.
  - The API runs with `TRUST_PROXY=true`, behind exactly one proxy.
- **Bugs found and fixed:**
  - The API bundle had inlined pdfkit, which only `@jb/reports` depends on, without its data files, so the built API crashed at start-up. Nothing had run the built bundle before, because `pnpm start` pointed at `dist/server.js` and the build writes `server.mjs`.
  - Fix: `tsdown` now keeps every npm package external (`deps.neverBundle`) and bundles only `@jb/*`. The image installs production dependencies flat (`pnpm deploy --config.node-linker=hoisted`), and the `start` scripts point at the `.mjs` files.
- **Tested locally** (DOMAIN=localhost, ports 8080/8443):
  - Images: a cold build takes about 16 minutes. The build stage copies only `apps/` and `packages/`, so an nginx-only change doesn't rebuild the workspace.
  - The stack: all 8 migrations applied; the seed ran with the guide's command; HTTP redirects to HTTPS; the headers are right, with one HSTS header (the API's copy is hidden).
  - The app in Chrome:
    - sign-in works, and the refresh cookie is Secure, HttpOnly and SameSite=Strict;
    - the session survives a reload;
    - seven screens open with no console errors or CSP violations, and the web font loads;
    - the Excel and PDF report downloads work.
  - The worker: its catch-up jobs ran against the API.
  - Restarts (NFR-06): the API stops in 1 s, and after `kill -9` it restarted on its own and came back healthy.
  - Backups (NFR-07): a backup and the restore drill inside the stack verified 58 tables and 217 rows.
- **CI:** a `docker` job that built all four images was added; it went when the CI workflow was removed (3 Dec 2026). Build locally with `pnpm prod build` after Dockerfile changes.
- **Not done:** Let's Encrypt needs a real domain, so it is untested. Off-site backup copies wait for the client.

### Phase 10 (in progress): User manual

- **`Doc/USER_MANUAL.md`**, for the client's staff, in plain language:
  - Part 1: the basics for everyone (sign-in, lockout and idle timeout, the menu and bell, DD/MM/YYYY and ৳, the draft → approval → stock steps, price tags and FIFO).
  - Parts 2–5: one part per built-in role (Store keeper, Kitchen staff, Manager, Admin), step by step, using the screens' own button and field names.
  - Part 6: the 15 reports and which role sees which. Part 7: common messages and what to do. A glossary at the end.
- **How it was checked:** every label it quotes was pulled from the screen source and checked to exist; the rules (back-dating 3 days, leftovers over ৳1,000, reversals, oil discard approval, the defaults in Settings) were read from the API and `SETTING_DEFAULTS`. It was not clicked through in a browser: the local stack's self-signed certificate isn't trusted by the browser pane. The UAT walk-through will cover that.
- **Found while writing it:**
  - **Fixed: Costing screen access (SRS 4.12, NFR-05).** `/costing` (cost breakdown, sales and margin) needed only `reports:view`, so the Store keeper could open it although the Reports screen hides costing and sales reports from that role. The report-category rule now lives in `@jb/contracts` (`canSeeReportCategory`) and is used by the reports catalogue, a new `authorizeReportCategory` middleware on `/costing/*`, and the web menu, route guard and tabs. Cost breakdown and month end are the costing category (Admin, or a custom role with `dashboard:view`); variance is the production category (Admin and Manager). So the Store keeper no longer sees Costing, and the Manager sees only Variance (`/costing` sends them there). Tests: `access.test.ts` (each role, and a custom role) and the web app's first test, `routes/navigation.test.ts`.
  - Reversals need `delete`, which only the Admin has by default (see Known gaps).
- If a setting default or a screen label changes, update the manual too.

### Phase 10 (in progress): UAT checklist

- **`Doc/UAT_CHECKLIST.md`**, for the client to run by hand on the UAT server, from a fresh database after `pnpm db:seed`:
  - Part A: preparation. Three users (`manager1`, `store1`, `cook1` with Main kitchen), a supplier, five materials, three food items and three recipes, all made on screen.
  - Part B: AT-01…12 as step tables (who, step, expected, tick box), in one sequence on one database: AT-12, AT-02, AT-01/03/07, AT-04, AT-08, AT-05, AT-06, AT-11, AT-09, AT-10.
  - Part C: a results table, a problem log and the client's sign-off.
- **Sample sales files:** `Doc/uat/at09-sales.csv` and `at10-sales.csv`. The tester replaces `DD/MM/YYYY` with the test day in Notepad (sales dates have no back-dating limit, but a sale dated before the cakes were made would look odd on the daily sheet).
- **How the sequence keeps the SRS figures:** each test that would mix stock gets its own material: Butter and Sugar for AT-02, Semolina (limit 25 kg) for AT-08, which uses damage records rather than production to bring stock down. AT-04 is the Sponge cake recipe again on the 5 kg of flour AT-01 leaves, then rejected. AT-06 needs a second 10 kg oil batch, because a batch closes only once. The sales files sell Sponge cake, so nothing is flagged as stock short. Sponge cake stock runs 38 → 35 (waste) → 32 → 27.
- **How it was checked:**
  - Every label and message was read from the screen source.
  - The whole sequence was run once as a temporary Playwright spec on one `justbaked_e2e` database, in the checklist's order, using the real files in `Doc/uat/` (5 Dec 2026). The kitchen screens, closing both oil batches, the leftover and the sales import and mapping were done on screen; the other records went through the API. It passed on the first run in 2.9 minutes: every expected figure held. The spec was then deleted, because `pnpm e2e` already covers each test on its own.
  - Not covered by that run: Part A done by hand on the setup screens (the spec wrote master data to the database), and the bell itself (the spec counted the store keeper's low-stock notifications in the database).

### Phase 10 (in progress): Purchase attachment (FR-PUR-01)

- **What:** one optional file per purchase (the supplier's invoice or receipt), the last missing piece of FR-PUR-01.
- **db:** `purchase_attachments` (migration `20261205080627_purchase_attachment`): `purchaseId` unique, cascade delete with a discarded draft, the file kept in Postgres as `bytea` so the backups (NFR-07) already include it.
- **contracts:** `PURCHASE_ATTACHMENT_TYPES` (PDF, JPEG, PNG), `PURCHASE_ATTACHMENT_MAX_BYTES` (5 MB), `purchaseAttachmentInputSchema` (file name + base64), `PurchaseDto.attachment` (name, type, size, who, when; never the bytes).
- **api:** `GET/PUT/DELETE /purchases/:id/attachment`.
  - GET needs `purchases:view` and sends the file inline with `Cache-Control: private, no-store`.
  - PUT and DELETE need `purchases:edit` and follow the purchase's own edit rules (draft or rejected, creator or Admin; BR-13). They hold the status with an `updateMany` claim, so a submit cannot slip in between.
  - The type comes from the file's first bytes, not its name or the browser. The file name is cleaned. The audit row holds the file details only.
  - The route gets an 8 MB JSON limit (5 MB as base64), like the sales import's own limit.
- **web:** an "Attachment (optional)" picker on the purchase form, uploaded after the purchase saves (if the upload fails, the purchase is kept and not sent). An Attachment card on the purchase page with Open (new tab), Replace and Remove. `lib/files.ts` holds the shared base64 reader, which the sales import now uses too.
- **Tests:** 10 API tests in `purchaseAttachment.test.ts`: open and headers; type sniffing; the 5 MB limit; replace and remove; locked after submit or approve and open again after a rejection; who may do what; audit; cascade. A temporary Playwright spec checked the screens (form, card, Open, Replace, Remove, the Manager's read-only view) and was then deleted.

### Phase 10 (in progress): Illustrated user guide and workflow video (7 Dec 2026)

- **For the client:** `Doc/manual/Just_Baked_User_Guide.pdf` (A4, about 25 pages; HTML source next to it) and `Doc/manual/Just_Baked_Workflow.mp4` (about 3 minutes 20 seconds, 1366×768, with captions). They show one working day: the store keeper's purchase → the Manager's approval and price tags → the kitchen's production → approval and cost per piece → the sales import → costing, reports and the dashboard. The guide adds the other screens (opening stock, damage, counts, recipes, oil, leftovers, setup, users, roles, audit), a troubleshooting table and a glossary. `USER_MANUAL.md` stays the full text reference and now points to them.
- **How they are made:** `pnpm --filter @jb/e2e manual` (Playwright, `apps/e2e/manual/`, the e2e database and ports) seeds demo data (users Nadia/Karim/Rafiq/Salma, seven materials, two suppliers, two recipes, two days of history), clicks through the app as each role, writes `Doc/manual/img/*.png`, and records the video. The video needs no ffmpeg: CDP screencast frames are drawn on a canvas in Chrome and encoded by MediaRecorder (H.264 MP4). A caption bar, chapter cards and a pointer are drawn in the page, and are hidden for the screenshots. Then `pnpm --filter @jb/e2e manual:pdf` prints the HTML to PDF. Regenerate both after any visible UI change.
- **Known look:** headless Chrome on this PC draws date boxes month/day (Windows' format), whatever the locale; the guide notes that date boxes follow the user's computer.

### Phase 10 (in progress): Vercel deployment (8 Dec 2026)

- **Where:** https://justbaked.vercel.app (Vercel project `justbaked`, region `sin1`), with Neon Postgres project `lively-thunder-26188400` (production branch). Guide: `Doc/DEPLOY_VERCEL.md`.
- **API:** `apps/api/src/vercel.ts` exports the Express app. `api/index.mjs` re-exports the built file as one serverless function, and `vercel.json` rewrites `/api/*` to it. The API now also lists the npm packages its bundled `@jb/*` code imports (`@prisma/adapter-pg`, `@prisma/client`, `decimal.js`, `pdfkit`), so the function can find them.
- **Web:** static `apps/web/dist`, an SPA fallback, and the nginx security headers moved into `vercel.json`.
- **Jobs:** the internal endpoints now also accept GET with `Authorization: Bearer` (Vercel Cron, `CRON_SECRET` = `WORKER_TOKEN`), with a test in `costing.test.ts`. Month-end runs daily at 00:30 Dhaka (running it again is safe). The sales sync runs daily, because the Hobby plan allows one cron run a day.
- **Limits:** Vercel caps requests at 4.5 MB, so the purchase attachment (was 5 MB) and the sales import file (was 7 MB) are now 3 MB everywhere (contracts, API, screens, manual). The user guide PDF still says 5 MB until it is regenerated. The login rate limit is kept per function instance.
- **Secrets:** production-only Vercel env vars: Neon pooled `DATABASE_URL`, random JWT and worker secrets. Migrations run from a computer against `DATABASE_URL_UNPOOLED`, kept in a git-ignored `.env.neon`.
- **Checked:** `pnpm check` 28/28; live health 200; a wrong login gives 401 from the database; cron without a token gives 401; the login page renders with no errors.

## Decisions made along the way

- **Precision:** unit costs are stored to 6 decimals and stock value to 4, so FIFO stays exact. Money totals are 2 decimals (BR-14).
- **Opening stock on the daily sheet:** counted in the "Adjusted" column, because the SRS sheet has no separate column for it.
- **Corrections to approved purchases:** reversal is only allowed while none of the stock has been used. After that, use a stock adjustment (BR-13).
- **Back-dating:** only the Admin can save or submit dates older than the limit (BR-15).
- **Approvals:** a stock count posts the difference against stock at the moment of approval, not when it was entered. The approver must differ from the creator, except for the Admin.

---

- **Production lines follow the recipe:** staff can change quantities but not add ingredients outside the recipe version.
- **Extra costs:** "percent of material cost" uses raw-material cost only, not prepared items or oil. Monthly-spread cost types can't be a recipe or production extra cost; Phase 7 spreads them at month end.
- **Oil-batch lines (until Phase 6):** they are recorded but take nothing from stock, and the production's cost stays "provisional" with an oil share of 0.
- **Reversal ledger rows** use the type they undo, with the opposite sign and the reference "PRD-… reversal", so the daily sheets net out.
- **Finished-stock alerts** are raised only for items that have a low-stock limit; selling out is normal for most items.
- **Restated costs (FR-CST-02):**
  - When an oil share or a material return changes a production's cost, only the stock still in its output lot is revalued.
  - Anything already sold, wasted or used as an ingredient keeps the cost it left at.
  - The production record holds the final cost; Phase 7 reports should read cost from the production, not from the lots.
- **Oil returned to the store** comes back as a new R- lot at the batch's cost per kg, not into the original purchase lots.
- **Reversals** are blocked once material has been returned from that production.
- **Bug found in the Phase 6 browser check and fixed:** if a production or oil batch saved but failed to submit, pressing Send again created a second draft. The form now opens the saved draft instead, and it checks for a missing oil batch before saving.
- **Bug found in the browser check and fixed:** in the recipe form, picking an ingredient showed the wrong unit (g instead of kg), because the unit list hadn't re-rendered yet. The unit dropdown is now driven by the form value, and the base unit is listed first.

### UI redesign: tomato red theme and dark mode (look only, no new features)

- **Tokens (`packages/ui/src/tokens.css`):** tomato red brand (`#a50e26` in light mode, the brighter `#c8102e` in dark) with an orange-red accent and warm greys (changed from purple on 7 Dec 2026; a warm monochrome attempt on another branch was dropped). Screens use semantic colours instead of greys: `canvas`, `surface`, `surface-2..4`, `fg`, `fg-2`, `fg-muted`, `fg-subtle`, `line-soft`, `line`, `line-strong`, and `brand-fg` for brand text. Each has a dark value under `.dark`; the status tints (rose, amber, emerald, sky, violet) also have dark values. New screens should use these tokens, not `slate-*` or `bg-white`.
- **Dark mode:** a toggle in the top bar (`useTheme` in `@jb/ui`). It follows the system until the user picks, and the choice is kept in localStorage (`jb-theme`). `apps/web/public/theme-init.js` sets the theme before the first paint; it is a file because the production CSP blocks inline scripts.
- **Shell:** light sidebar (dark surface in dark mode) where only the active item is filled red with white text, gradient JB mark, red favicon and login. DM Sans now loads from `index.html` (the CSS `@import` was being dropped).
- **Dashboard:** sparklines on the Sales, Production cost, Gross margin and Waste cards, drawn from the existing daily series and shown once two or more days have a figure. Sales is now an area chart. Chart colours come from `CHART_THEME`: tomato, teal and amber in fixed order, with lighter steps for dark mode; amber is under 3:1 on white, so the legends and the table view stay. Legends keep series order.
- **Checked in the browser** in both themes: dashboard, purchases list and form, opening stock.
- **Not built:** the mockup's "vs last month" change, because the SRS defines no period comparison.

## Next: Phase 10, Hardening and go-live

Scope (plan section 7):

- ~~NFR-01/02 load test~~ done; see "Phase 10 (in progress): Load test" above.
- ~~Backups and a restore drill (NFR-07)~~ done; see "Phase 10 (in progress): Backups and restore drill" above.
- ~~Security review (NFR-05)~~ done; see "Phase 10 (in progress): Security review" above.
- ~~Playwright tests for AT-01…12~~ done; see "Phase 10 (in progress): Browser acceptance tests" above.
- ~~Production Docker Compose (api, worker, web, nginx, HTTPS)~~ done; see "Phase 10 (in progress): Production Docker Compose" above. Go-live itself waits for the client's server and domain.
- ~~User manual~~ drafted; see "Phase 10 (in progress): User manual" above.
- ~~UAT checklist~~ drafted; see "Phase 10 (in progress): UAT checklist" above. The full sequence passed on one database. Still to do: the client runs it on a UAT server and signs off.

Things to remember:

- **Rerun the load test** after any change to the dashboard, reports, daily sheets or sales posting: `pnpm --filter @jb/api perf --reuse`.
- **Sales app:** the real `SalesAdapter` still waits for the client's API docs. When it stores an API key, encrypt it at rest (NFR-05).
- **Backups:** run `pnpm db:restore-drill` before go-live and monthly; decide with the client where the off-site copies go.
- **Login rate limit** is in memory: if the API ever runs as more than one process, move it to Postgres or Redis.

## Phase 9 plan notes (done): Dashboard and reports

Scope: FR-DSH-01…05 and FR-RPT-01…08, plus the `reports` package (Excel and A4 PDF with the company name and logo, filters, print date and page numbers). Done when every chart filters by date, branch, kitchen and section and every report exports.

Things to remember:

- **Data to build on:** costing breakdown, variance, leftover summary, stock and finished daily sheets, price history and sales runs already exist as APIs. Reports should reuse them, not recompute.
- **Per-report access:** report-level permission limits (Manager: stock and production; Store keeper: stock) were deferred to this phase. Kitchen staff must get "Access denied" on reports (AT-12).
- **Dashboard alerts (FR-DSH-04):** low and out-of-stock materials and items, pending approvals, unmapped sales items (`/sales/unmapped`), and old oil batches.
- **Performance:** NFR-01 needs the dashboard under 3 seconds with 12 months of data. Sales posting does about 10 queries per line, so a 5,000-row import needs measuring in Phase 10.

## Phase 8 plan notes (done): Sales integration

Scope: FR-SAL-01…09. Done when AT-09 (same CSV imported twice gives no duplicates) and AT-10 (unknown item held for mapping, then imported) pass.

Things to remember:

- **Finished stock:** sales take finished stock FIFO with `consumeFinished`. That needs an `allowShortage` option like the raw-material `consume`; short sales are imported and flagged (FR-SAL-07, BR-12 exception). Record cost of goods sold per line.
- **Breakdown columns:** fill `sales`, `margin` and `marginPct` in the cost breakdown (BR-09/10, `margin` in the domain). The PRD burger example (19 sold at ৳180 → ৳3,420 sales, ৳1,120 margin) should then pass end to end.
- **Duplicates:** `saleDedupKey` is already in the domain (AT-09). Add a sales-sync job to `apps/worker/src/jobs.ts` the same way as month end (an internal endpoint plus the worker token).
- **Open item:** the client still has to provide sales app API docs or a sample CSV.

## Phase 7 plan notes (done): Costing

Scope: FR-CST-01…05 and the month-end spreading job in the worker. Done when the cost breakdown screen matches the PRD burger example.

Things to remember:

- **Monthly spreading:** monthly-spread extra cost types (BR-08) are spread over the month's approved productions in their sections, in proportion to material cost (`spreadMonthly`). Use `recostProduction` so the remaining output is revalued the same way as oil shares.
- **Estimates:** until month end, FR-CST-03 shows an estimate based on the previous month.
- **Cost breakdown and variance:** the cost breakdown (FR-CST-04) and variance against the recipe estimate (FR-CST-05) can use the stored parts (`materialCost`, `preparedItemCost`, `oilCost`, `extraCost`) and `estimateVersion`.

## Phase 6 plan notes (done): Oil batches and leftovers

Scope: FR-OIL-01…07, FR-LFT-01…06, provisional → final cost (FR-CST-02). Done when AT-05, AT-06 and AT-11 pass end to end.

Things to remember:

- **Linking oil to production:** production lines with `fromOilBatch` must link to an open oil batch (FR-PRD-05).
  - On close, allocate with `allocateOilBatch` and set the production's `oilCost`, `totalCost` and `unitCost`, and mark `costStatus = final`.
  - The finished lot's unit cost then changes. Decide how to treat output that has already been sold or used (re-cost the remaining lots only, and post the difference as a cost adjustment).
- **Leftovers:** use `consumeFinished` with the finished ledger types `waste`, `staff_meal` and `conversion`. "Keep for tomorrow" moves no stock.
- **Returns:** FR-LFT-05 (returning unused issued materials) can use `returnToLots`.

## Phase 5 (done): Recipes and production

Scope: FR-RCP-01…07, FR-PRD-01…10, FR-FGS-01…04, plus the kitchen tablet mode (NFR-08: a production recorded in under 1 minute).
Done when: AT-04 (approval blocked when an ingredient is short) and AT-07 (yield 95%) pass end to end.

Things to remember:

- **Recipe data:** recipes are versioned, and a production keeps the version it used. Recipes can include prepared items (the domain already has `findRecipeCycle`). Finished food is held as lots with FIFO, like raw materials.
- **Kitchen staff lookups:** kitchen staff have no `masterData:view`, so production screens need their own read-only lookup endpoints (recipes, items) limited to their own kitchen (`kitchenScope(req)`).
- **Oil batches:** reusable ingredients (oil) are Phase 6. For now a recipe line can be marked "from oil batch" and production keeps the field.
- **Extra costs:** apply extra cost types to production now (BR-07). Monthly spreading comes in Phase 7.

## Open items for the client (from PRD/SRS)

1. Sales app name, API docs and test credentials, or a sample CSV (needed in Phase 8).
2. Number of users per role.
3. Logo (it can now be uploaded in Settings).
4. Start date and go-live target.
5. Hosting choice and domain.
6. Where off-site backup copies go (another disk, cloud storage), for NFR-07.

## Known gaps to revisit

- Purchase form: its unit dropdown has the same loose binding that was fixed in the recipe form. It shows the right unit today only because the base unit is listed first.

- Date pickers use the browser's own format (mm/dd/yyyy on this machine). Consider a DD/MM/YYYY picker.
- `JWT_REFRESH_SECRET` in `.env.example` is unused and can be removed.
- The production API image is about 850 MB. Most of it is Prisma's CLI, engines and Studio, plus TypeScript, which pnpm installs as optional peers of `@prisma/client`; the API doesn't need them at run time. Trim them once there is time to test it.
- **Reversals:** reversing a purchase or production needs `purchases:delete` / `production:delete`, which only the Admin has by default. The manual says so. Confirm with the client that the Manager should not reverse.
- The Let's Encrypt steps in `Doc/DEPLOY.md` are untested: they need a real domain pointing at a server.
- The reference repo INV-KINPOWER has `.env` files committed on GitHub. Rotate those secrets.
