import { defineConfig } from '@playwright/test';
import { API_PORT, E2E_DB_URL, WEB_PORT, WEB_URL } from './src/env';

/**
 * SRS 10.1 acceptance tests AT-01…12 in a real browser against the real API and Postgres.
 * Tests share one database and reset it before each test, so they run one at a time.
 * Uses the installed Google Chrome (channel "chrome"), so no browser download is needed.
 */
export default defineConfig({
  testDir: './tests',
  globalSetup: './src/globalSetup.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB_URL,
    channel: 'chrome',
    viewport: { width: 1366, height: 900 },
    locale: 'en-GB',
    timezoneId: 'Asia/Dhaka',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'pnpm --filter @jb/api exec tsx src/server.ts',
      url: `http://localhost:${API_PORT}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NODE_ENV: 'test',
        API_PORT: String(API_PORT),
        DATABASE_URL: E2E_DB_URL,
        CORS_ORIGIN: WEB_URL,
        JWT_ACCESS_SECRET: 'e2e-only-secret-0123456789abcdef',
        BCRYPT_ROUNDS: '4',
        WORKER_TOKEN: '',
      },
    },
    {
      command: `pnpm --filter @jb/web exec vite --port ${WEB_PORT} --strictPort`,
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { API_PROXY_TARGET: `http://localhost:${API_PORT}` },
    },
  ],
});
