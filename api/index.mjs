// Vercel serverless function: the whole /api/v1 Express app (built by `pnpm --filter @jb/api build`).
// vercel.json rewrites every /api/* request here. See Doc/DEPLOY_VERCEL.md.
export { default } from '../apps/api/dist/vercel.mjs';
