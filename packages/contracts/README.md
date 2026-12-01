# @jb/contracts

Zod schemas and TypeScript types shared by `web`, `api` and `worker`.
Write the contract here **before** building an endpoint or a screen.

Rules:

- No imports from other `@jb/*` packages.
- Money and quantity values cross the wire as decimal strings (`moneySchema`, `qtySchema`).
- Name each schema `<thing>Schema` and export its inferred type as `<Thing>`.
