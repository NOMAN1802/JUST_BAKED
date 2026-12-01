# @jb/web

The React 19 + Vite + Tailwind v4 admin and kitchen UI.

- Screens live in `src/pages/<area>/`; data access uses RTK Query endpoints injected into `src/services/baseApi.ts`.
- Use `@jb/ui` components first. Add a new shared component to `packages/ui`, not here.
- Form schemas come from `@jb/contracts`.
- `pnpm --filter @jb/web dev`: http://localhost:5173 (proxies `/api` to :5000)
