/**
 * NFR-01/02 load test. Builds 12 months of data in a separate database (justbaked_load), then
 * times the API in process:
 *   - list and form screens under 2 s, the dashboard under 3 s (NFR-01)
 *   - a 5,000-row sales CSV imported in under 60 s (NFR-01)
 *   - 30 users opening screens at once (NFR-02)
 *
 *   pnpm --filter @jb/api perf            build the data, then measure
 *   pnpm --filter @jb/api perf --reuse    measure again on the data already built
 *   … --reuse --only=dashboard,csv         only the checks whose name contains one of these
 *
 * Exits with 1 when a target is missed.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { config as loadDotenv } from 'dotenv';
import pg from 'pg';
import request from 'supertest';
import { createPrismaClient } from '@jb/db';
import { createApp } from '../src/app';
import { loadEnv } from '../src/config/env';
import { isoDate, todayDhaka, toDate } from '../src/lib/dates';
import { connectDb, db } from '../src/lib/prisma';
import { DEFAULT_SCALE, seedLoadData } from './seed';

loadDotenv({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });

const LOAD_DB_URL =
  process.env.DATABASE_URL_LOAD ?? 'postgresql://justbaked:justbaked@localhost:5433/justbaked_load';
for (const other of [process.env.DATABASE_URL, process.env.DATABASE_URL_TEST])
  if (other && other === LOAD_DB_URL)
    throw new Error('DATABASE_URL_LOAD must point at its own database');

const reuse = process.argv.includes('--reuse');
const only = process.argv
  .find((a) => a.startsWith('--only='))
  ?.slice(7)
  .toLowerCase()
  .split(',')
  .filter(Boolean);
const wanted = (name: string) => !only || only.some((o) => name.toLowerCase().includes(o));
const log = (msg: string) => console.info(`[perf] ${msg}`);

/** Creates the load database if needed, empties it and applies every migration. */
const freshDatabase = async () => {
  const dbName = new URL(LOAD_DB_URL).pathname.slice(1);
  const adminUrl = new URL(LOAD_DB_URL);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (exists.rowCount === 0) await admin.query(`CREATE DATABASE "${dbName}"`);
  await admin.end();
  const client = new pg.Client({ connectionString: LOAD_DB_URL });
  await client.connect();
  await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  await client.end();
  const dbDir = path.resolve(import.meta.dirname, '../../../packages/db');
  execFileSync(
    process.execPath,
    [path.join(dbDir, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'],
    { cwd: dbDir, env: { ...process.env, DATABASE_URL: LOAD_DB_URL }, stdio: 'pipe' },
  );
};

interface Result {
  name: string;
  ms: number[];
  targetMs: number;
  note?: string;
}
const results: Result[] = [];

const main = async () => {
  const started = performance.now();
  let login: { username: string; password: string };
  let activeItemCodes: string[];
  if (reuse) {
    const prisma = createPrismaClient(LOAD_DB_URL);
    const password = randomBytes(18).toString('base64url');
    const user = await prisma.user.update({
      where: { username: 'loadtest' },
      data: {
        passwordHash: await bcrypt.hash(password, 4),
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
    activeItemCodes = (
      await prisma.foodItem.findMany({
        where: { productions: { some: {} } },
        select: { code: true },
        orderBy: { code: 'asc' },
      })
    ).map((i) => i.code);
    await prisma.$disconnect();
    login = { username: user.username, password };
    log('reusing the data already in justbaked_load');
  } else {
    log('creating justbaked_load and applying migrations');
    await freshDatabase();
    const prisma = createPrismaClient(LOAD_DB_URL);
    const seeded = await seedLoadData(prisma, DEFAULT_SCALE, log);
    await prisma.$disconnect();
    login = seeded;
    activeItemCodes = seeded.activeItemCodes;
    log(
      `seeded in ${((performance.now() - started) / 1000).toFixed(0)} s: ${JSON.stringify(seeded.counts)}`,
    );
  }

  loadEnv({
    ...process.env,
    NODE_ENV: 'development',
    DATABASE_URL: LOAD_DB_URL,
    JWT_ACCESS_SECRET: randomBytes(32).toString('hex'),
    BCRYPT_ROUNDS: '4',
  });
  connectDb(LOAD_DB_URL);
  const app = createApp({ CORS_ORIGIN: 'http://localhost:5173', TRUST_PROXY: false });
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ login: login.username, password: login.password });
  if (res.status !== 200) throw new Error(`login failed: ${res.status}`);
  const auth = { Authorization: `Bearer ${res.body.data.accessToken as string}` };

  const get = async (url: string) => {
    const t = performance.now();
    const r = await request(app).get(`/api/v1${url}`).set(auth);
    const ms = performance.now() - t;
    if (r.status !== 200) throw new Error(`GET ${url} → ${r.status} ${JSON.stringify(r.body)}`);
    return ms;
  };
  /** Three runs each: the first is cold (nothing cached in Postgres or Node). */
  const time = async (name: string, url: string, targetMs: number) => {
    if (!wanted(name)) return;
    const ms = [await get(url), await get(url), await get(url)];
    results.push({ name, ms, targetMs });
    log(`${name}: ${ms.map((m) => m.toFixed(0)).join(' / ')} ms`);
  };

  const today = todayDhaka();
  const yearAgo = isoDate(new Date(toDate(today).getTime() - 365 * 86_400_000));
  const monthAgo = isoDate(new Date(toDate(today).getTime() - 30 * 86_400_000));
  const year = `from=${yearAgo}&to=${today}`;
  const month = `from=${monthAgo}&to=${today}`;
  const anyMaterial = await db().material.findFirstOrThrow({ where: { code: 'LM-0001' } });
  const anyItem = await db().foodItem.findFirstOrThrow({ where: { code: 'LI-0001' } });
  const anyRun = await db().salesImportRun.findFirstOrThrow({ orderBy: { startedAt: 'desc' } });
  const anyProduction = await db().production.findFirstOrThrow({ orderBy: { date: 'desc' } });
  const anyPurchase = await db().purchase.findFirstOrThrow({ orderBy: { date: 'desc' } });

  // ── NFR-01: dashboard under 3 s with 12 months of data ──
  await time('Dashboard, 12 months', `/reports/dashboard?${year}`, 3000);
  await time('Dashboard, 30 days', `/reports/dashboard?${month}`, 3000);

  // ── NFR-01: list and form screens under 2 s ──
  const screens: [string, string][] = [
    ['Purchases list', '/purchases'],
    ['Purchase form', `/purchases/${anyPurchase.id}`],
    ['Price history', `/purchases/price-history?materialId=${anyMaterial.id}`],
    ['Productions list', '/production'],
    ['Production form', `/production/${anyProduction.id}`],
    ['Production options', '/production/options'],
    ['Live stock', '/stock/live'],
    ['Stock alerts', '/stock/alerts'],
    ['Stock daily sheet', '/stock/daily-sheet'],
    ['Material lots', `/stock/materials/${anyMaterial.id}/lots`],
    ['Material ledger', `/stock/materials/${anyMaterial.id}/ledger`],
    ['Finished stock', '/finished-stock'],
    ['Finished daily sheet', '/finished-stock/daily-sheet'],
    ['Finished item ledger', `/finished-stock/items/${anyItem.id}/ledger`],
    ['Leftovers list', '/leftovers'],
    ['Sales runs', '/sales/runs'],
    ['Sales run (1,000 lines)', `/sales/runs/${anyRun.id}`],
    ['Unmapped sales', '/sales/unmapped'],
    ['Recipes list', '/recipes'],
    ['Materials list', '/master/materials'],
    ['Food items list', '/master/food-items'],
    ['Approvals inbox', '/approvals'],
    ['Audit log', '/audit-logs'],
    ['Notifications', '/notifications'],
  ];
  for (const [name, url] of screens) await time(name, url, 2000);

  // Reports over a month (the usual view) and over a year (the heaviest). The SRS sets no report
  // target, so they are held to the dashboard's 3 s.
  const keys = (await request(app).get('/api/v1/reports').set(auth)).body.data as { key: string }[];
  for (const { key } of keys) {
    await time(`Report ${key}, 30 days`, `/reports/${key}?${month}`, 3000);
    await time(`Report ${key}, 12 months`, `/reports/${key}?${year}`, 3000);
  }
  await time('Cost breakdown, 12 months', `/costing/breakdown?${year}&groupBy=item`, 3000);
  await time('Cost variance, 12 months', `/costing/variance?${year}`, 3000);

  // ── NFR-02: 30 users at once ──
  const crowd = async (name: string, urls: string[], targetMs: number) => {
    if (!wanted(name)) return;
    const t = performance.now();
    const each = await Promise.all(urls.map((u) => get(u)));
    const wall = performance.now() - t;
    results.push({ name, ms: [Math.max(...each)], targetMs, note: `wall ${wall.toFixed(0)} ms` });
    log(`${name}: slowest ${Math.max(...each).toFixed(0)} ms, wall ${wall.toFixed(0)} ms`);
  };
  const lists = screens.map(([, u]) => u);
  await crowd(
    '30 users open list screens at once',
    Array.from({ length: 30 }, (_, i) => lists[i % lists.length]!),
    2000,
  );
  await crowd(
    '30 users: 25 lists + 5 dashboards (30 days)',
    Array.from({ length: 30 }, (_, i) =>
      i % 6 === 0 ? `/reports/dashboard?${month}` : lists[i % lists.length]!,
    ),
    3000,
  );

  // ── NFR-01: a 5,000-row CSV in under 60 s ──
  if (wanted('CSV import')) await csvImport(app, auth, today, activeItemCodes);
  summary();
  await db().$disconnect();
};

/** A fresh file each run (receipts carry the time), so a rerun is not skipped as duplicates. */
const csvImport = async (
  app: ReturnType<typeof createApp>,
  auth: Record<string, string>,
  today: string,
  activeItemCodes: string[],
) => {
  const tag = Date.now().toString(36);
  const [y, m, d] = today.split('-');
  const rows = [
    'sale_date,sale_time,receipt_no,line_no,item_code,item_name,quantity,unit_price,discount,net_amount,outlet',
  ];
  for (let i = 0; i < 5000; i++) {
    const code = activeItemCodes[i % activeItemCodes.length]!;
    const qty = 1 + (i % 2);
    const net = qty === 1 ? '150' : '300';
    rows.push(
      `${d}/${m}/${y},14:00,LT-${tag}-${Math.floor(i / 4)},${(i % 4) + 1},${code},,${qty},150,0,${net},Main`,
    );
  }
  const file = {
    fileName: 'load-5000.csv',
    content: Buffer.from(rows.join('\r\n')).toString('base64'),
  };
  let t = performance.now();
  const preview = await request(app).post('/api/v1/sales/import/preview').set(auth).send(file);
  const previewMs = performance.now() - t;
  if (preview.status !== 200) throw new Error(`preview → ${preview.status}`);
  results.push({ name: 'CSV preview, 5,000 rows', ms: [previewMs], targetMs: 60_000 });
  log(`CSV preview: ${previewMs.toFixed(0)} ms, ${JSON.stringify(preview.body.data.counts)}`);
  t = performance.now();
  const imported = await request(app).post('/api/v1/sales/import').set(auth).send(file);
  const importMs = performance.now() - t;
  if (imported.status !== 200 && imported.status !== 201)
    throw new Error(`import → ${imported.status} ${JSON.stringify(imported.body)}`);
  const run = imported.body.data as { imported: number; shortages: number; failed: number };
  results.push({
    name: 'CSV import, 5,000 rows',
    ms: [importMs],
    targetMs: 60_000,
    note: `${run.imported} imported, ${run.shortages} short, ${run.failed} failed`,
  });
  log(`CSV import: ${importMs.toFixed(0)} ms (${run.imported} imported)`);
  if (run.imported !== 5000) throw new Error(`expected 5,000 lines imported, got ${run.imported}`);
};

const summary = () => {
  const over = (r: Result) => Math.max(...r.ms) > r.targetMs;
  const failed = results.filter(over);
  console.info('\n| Check | Runs (ms) | Target | Result |\n| --- | --- | --- | --- |');
  for (const r of results)
    console.info(
      `| ${r.name} | ${r.ms.map((x) => x.toFixed(0)).join(' / ')}${r.note ? ` (${r.note})` : ''} | ${r.targetMs / 1000} s | ${over(r) ? '**FAIL**' : 'pass'} |`,
    );
  console.info(`\n${results.length - failed.length}/${results.length} within target`);
  process.exitCode = failed.length ? 1 : 0;
};

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
