# Just Baked: Work Log

A running record of what has been built, where it stands, and how to pick up again.
The plan is in [PROJECT_PLAN.md](PROJECT_PLAN.md) and the working rules are in [../CLAUDE.md](../CLAUDE.md).

---

## Where we are (end of 1 Dec 2026)

**Phases 0–4 of 10 are done and committed on `main`.** Next up: **Phase 5: Recipes and production.**

| Phase | What                                                                                              | Commit    | Status |
| ----- | ------------------------------------------------------------------------------------------------- | --------- | ------ |
| 0     | Foundation: Turborepo, CI, Docker Postgres, CLAUDE.md                                             | `2b5715a` | ✅     |
| 1     | Domain engine: FIFO, landed cost, oil allocation, margin… (AT-01/02/05/06/07/08/09 as unit tests) | `2b5715a` | ✅     |
| 2     | Auth, users, roles, audit log (AT-12)                                                             | `2b5715a` | ✅     |
| 3     | Setup and master data, Excel import/export, settings                                              | `7616a14` | ✅     |
| 4     | Purchases, FIFO stock, approvals, alerts, notifications (AT-01/02/03/08 end to end)               | `b793e75` | ✅     |
| 5     | Recipes and production (FR-RCP, FR-PRD, FR-FGS)                                                   | –         | ⏭ next |
| 6     | Oil batches and leftovers (FR-OIL, FR-LFT)                                                        | –         |        |
| 7     | Costing (FR-CST)                                                                                  | –         |        |
| 8     | Sales integration (FR-SAL)                                                                        | –         |        |
| 9     | Dashboard and reports (FR-DSH, FR-RPT)                                                            | –         |        |
| 10    | Hardening and go-live                                                                             | –         |        |

**Checks at the end of the day:** `pnpm check` is green (23/23 tasks). Tests: 47 domain, 68 API integration, 3 UI.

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

## Decisions made along the way

- **Precision:** unit costs are stored to 6 decimals and stock value to 4, so FIFO stays exact. Money totals are 2 decimals (BR-14).
- **Opening stock on the daily sheet:** counted in the "Adjusted" column, because the SRS sheet has no separate column for it.
- **Corrections to approved purchases:** reversal is only allowed while none of the stock has been used. After that, use a stock adjustment (BR-13).
- **Back-dating:** only the Admin can save or submit dates older than the limit (BR-15).
- **Approvals:** a stock count posts the difference against stock at the moment of approval, not when it was entered. The approver must differ from the creator, except for the Admin.

---

## Next: Phase 5, Recipes and production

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

- The optional purchase attachment (FR-PUR-01) isn't built yet.
- Per-report permission limits (Manager: stock + production; Store keeper: stock) belong in Phase 9.
- Date pickers use the browser's own format (mm/dd/yyyy on this machine). Consider a DD/MM/YYYY picker.
- `JWT_REFRESH_SECRET` in `.env.example` is unused and can be removed.
- The reference repo INV-KINPOWER has `.env` files committed on GitHub. Rotate those secrets.
