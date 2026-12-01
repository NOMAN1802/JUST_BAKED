# Just Baked: Supply Management System

A Turborepo monorepo (pnpm). Read `CLAUDE.md` for the rules, `Doc/PROJECT_PLAN.md` for the plan and `Doc/WORKLOG.md` for progress and how to resume.

## Quick start

```
cp .env.example .env      # then set SEED_ADMIN_PASSWORD
pnpm install
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

- Web: http://localhost:5173
- API: http://localhost:5000/api/v1/health

Sign in as `admin` with the `SEED_ADMIN_PASSWORD` from your `.env`.
