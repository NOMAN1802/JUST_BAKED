# ADR-001: PostgreSQL + Prisma instead of MongoDB

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

INV-KINPOWER, our design reference, uses MongoDB with Mongoose. The Just Baked SRS asks for:

- stock-changing actions that run in one transaction with row locking, so that no lot is consumed twice (NFR-04);
- stock and finished-goods ledgers whose balance always equals current stock (NFR-03);
- exact decimals: quantities to 3 dp and money to 2 dp (BR-14);
- many strict relations (recipe versions, lot uses, oil-batch links, mappings) and a read-only audit log (NFR-12).

## Decision

Use **PostgreSQL 16** with **Prisma 7**, through the `@prisma/adapter-pg` driver adapter.

- Quantities are stored as `Decimal(14,3)` and money as `Decimal(14,2)`. Math is done in `@jb/domain` with `decimal.js`.
- FIFO consumption locks the candidate lots with `SELECT … FOR UPDATE` inside a `prisma.$transaction` (raw SQL where needed).
- The audit log is append-only, enforced by a trigger that rejects UPDATE and DELETE.
- Background jobs use `pg-boss`, so no extra Redis is needed.

## Consequences

- The UI and the Express module pattern from INV-KINPOWER carry over; the Mongoose models do not.
- Migrations are versioned in `packages/db/prisma/migrations`.
- Local development needs Docker (`pnpm db:up`).
