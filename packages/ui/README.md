# @jb/ui

The Just Baked design system. The layout language is based on INV-KINPOWER; the brand is tomato red, with light and dark themes.

- `tokens.css`: Tailwind v4 `@theme` tokens: tomato red brand, semantic neutrals (`canvas`, `surface`, `fg`, `line`, `brand-fg`) and their dark values (`.dark` on <html>). The app loads DM Sans in its `index.html`.
- Layout: `ShellLayout`, `Sidebar` (nav items as data), `Topbar`
- Components: `StatCard`, `StatusBadge` (all SRS workflow statuses), `PageHeader`, `EmptyState`
- Helpers: `cn`, `formatMoney` (৳), `formatDate` (DD/MM/YYYY, Asia/Dhaka)

The consuming app must let Tailwind scan this package. See `apps/web/src/index.css` (`@source`).
Components here are presentational only: no data fetching and no domain logic.
