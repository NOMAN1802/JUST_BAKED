# Just Baked: Work Log

A running record of what has been built, where it stands, and how to pick up again.
The plan is in [PROJECT_PLAN.md](PROJECT_PLAN.md) and the working rules are in [../CLAUDE.md](../CLAUDE.md).

---

## Where we are (2 Dec 2026)

**Phases 0–4 are done and committed on `main`. Phase 5 is built and tested but not committed yet** (worktree branch `claude/log-review-43bbe9`). Next up: **Phase 6: Oil batches and leftovers.**

| Phase | What                                                                                              | Commit    | Status         |
| ----- | ------------------------------------------------------------------------------------------------- | --------- | -------------- |
| 0     | Foundation: Turborepo, CI, Docker Postgres, CLAUDE.md                                             | `2b5715a` | ✅             |
| 1     | Domain engine: FIFO, landed cost, oil allocation, margin… (AT-01/02/05/06/07/08/09 as unit tests) | `2b5715a` | ✅             |
| 2     | Auth, users, roles, audit log (AT-12)                                                             | `2b5715a` | ✅             |
| 3     | Setup and master data, Excel import/export, settings                                              | `7616a14` | ✅             |
| 4     | Purchases, FIFO stock, approvals, alerts, notifications (AT-01/02/03/08 end to end)               | `b793e75` | ✅             |
| 5     | Recipes, production, finished stock (AT-01/03/04/07 end to end)                                   | –         | ✅ uncommitted |
| 6     | Oil batches and leftovers (FR-OIL, FR-LFT)                                                        | –         | ⏭ next         |
| 7     | Costing (FR-CST)                                                                                  | –         |                |
| 8     | Sales integration (FR-SAL)                                                                        | –         |                |
| 9     | Dashboard and reports (FR-DSH, FR-RPT)                                                            | –         |                |
| 10    | Hardening and go-live                                                                             | –         |                |

**Checks:** `pnpm check` is green (23/23 tasks). Tests: 54 domain, 85 API integration, 3 UI. The Phase 5 screens were checked in the browser at tablet size (768×1024), going recipe → production → shortage block → approval → finished stock.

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

---

## What each phase delivered

### Phase 0: Foundation

- Monorepo layout:
  - Apps: `apps/web` (React 19, Vite 8, Tailwind 4, RTK Query), `apps/api` (Express 5), `apps/worker`.
  - Packages: `contracts`, `domain`, `db` (Prisma 7 + Postgres 16), `ui`, `config`.
- CI in `.github/workflows/ci.yml`, running against a Postgres service.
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
- **Bug found in the browser check and fixed:** in the recipe form, picking an ingredient showed the wrong unit (g instead of kg), because the unit list hadn't re-rendered yet. The unit dropdown is now driven by the form value, and the base unit is listed first.

## Next: Phase 6, Oil batches and leftovers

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

## Known gaps to revisit

- Purchase form: its unit dropdown has the same loose binding that was fixed in the recipe form. It shows the right unit today only because the base unit is listed first.
- The production screen has no oil-batch picker yet (Phase 6).

- The optional purchase attachment (FR-PUR-01) isn't built yet.
- Per-report permission limits (Manager: stock + production; Store keeper: stock) belong in Phase 9.
- Date pickers use the browser's own format (mm/dd/yyyy on this machine). Consider a DD/MM/YYYY picker.
- `JWT_REFRESH_SECRET` in `.env.example` is unused and can be removed.
- The reference repo INV-KINPOWER has `.env` files committed on GitHub. Rotate those secrets.
