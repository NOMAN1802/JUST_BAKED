import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * Records the illustrated user guide's screenshots and the workflow video (Doc/manual/).
 * Same servers and database as the acceptance tests; run with `pnpm --filter @jb/e2e manual`.
 */
export default defineConfig({
  ...base,
  testDir: './manual',
  timeout: 30 * 60_000,
  reporter: 'list',
  use: { ...base.use, actionTimeout: 20_000, trace: 'off' },
});
