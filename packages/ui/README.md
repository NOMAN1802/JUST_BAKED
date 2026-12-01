# @jb/ui

The Just Baked design system. The layout language is based on INV-KINPOWER; the brand is warm caramel.

- `tokens.css`: Tailwind v4 `@theme` tokens (brand, status colours, card shadow, DM Sans)
- Layout: `ShellLayout`, `Sidebar` (nav items as data), `Topbar`
- Components: `StatCard`, `StatusBadge` (all SRS workflow statuses), `PageHeader`, `EmptyState`
- Helpers: `cn`, `formatMoney` (৳), `formatDate` (DD/MM/YYYY, Asia/Dhaka)

The consuming app must let Tailwind scan this package. See `apps/web/src/index.css` (`@source`).
Components here are presentational only: no data fetching and no domain logic.
