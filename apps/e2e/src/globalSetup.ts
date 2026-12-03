import { execFileSync } from 'node:child_process';
import path from 'node:path';
import pg from 'pg';
import { E2E_DB_URL } from './env';

/** Creates the e2e database if needed, wipes it and applies every migration. */
export default async function globalSetup() {
  const dbName = new URL(E2E_DB_URL).pathname.slice(1);
  const adminUrl = new URL(E2E_DB_URL);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  try {
    await admin.connect();
  } catch (e) {
    throw new Error(`Cannot reach Postgres. Start it with "pnpm db:up". ${(e as Error).message}`, {
      cause: e,
    });
  }
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (exists.rowCount === 0) await admin.query(`CREATE DATABASE "${dbName}"`);
  await admin.end();

  const client = new pg.Client({ connectionString: E2E_DB_URL });
  await client.connect();
  await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  await client.end();

  const dbDir = path.resolve(import.meta.dirname, '../../../packages/db');
  const prismaCli = path.join(dbDir, 'node_modules/prisma/build/index.js');
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: dbDir,
    env: { ...process.env, DATABASE_URL: E2E_DB_URL },
    stdio: 'pipe',
  });
}
