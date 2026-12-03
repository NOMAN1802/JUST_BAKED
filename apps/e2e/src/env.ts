/**
 * Where the end-to-end stack runs. Its own database and ports, so `pnpm dev` (api :5000, web :5173)
 * and the development database are never touched.
 */
export const E2E_DB_URL =
  process.env.DATABASE_URL_E2E ?? 'postgresql://justbaked:justbaked@localhost:5433/justbaked_e2e';
export const API_PORT = Number(process.env.E2E_API_PORT ?? 5100);
export const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5174);
export const API_URL = `http://localhost:${API_PORT}/api/v1`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;

/** A throwaway password for the seeded test users; this database holds only test data. */
export const PASSWORD = 'E2e-pass-123';

if (process.env.DATABASE_URL && process.env.DATABASE_URL === E2E_DB_URL) {
  throw new Error('DATABASE_URL_E2E must point at a different database than DATABASE_URL');
}
