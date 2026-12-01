import path from 'node:path';
import { config as loadDotenv } from 'dotenv';

loadDotenv({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });

/** The integration-test database; never the development database. */
export const TEST_DB_URL =
  process.env.DATABASE_URL_TEST ?? 'postgresql://justbaked:justbaked@localhost:5433/justbaked_test';

if (process.env.DATABASE_URL && TEST_DB_URL === process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL_TEST must point at a different database than DATABASE_URL');
}
