import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SYSTEM_ROLES } from '@jb/contracts';
import { todayDhaka } from '../src/lib/dates';
import { db } from '../src/lib/prisma';
import { setSalesAdapter, type ExternalSaleLine } from '../src/modules/sales/sales.adapter';
import { syncSettings } from '../src/modules/sales/sales.service';
import { api, bearer, createUser, loginAs, resetDb } from './helpers';

const today = todayDhaka();
const dmy = today.split('-').reverse().join('/');
let admin: string;
let boss: string;
let cook: string;
type Key = 'kg' | 'burger' | 'cake';
let ids: Record<Key, string>;

const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');
const post = (url: string, token: string, body: object = {}) =>
  api().post(url).set(bearer(token)).send(body);

/** The SRS 8.2 example file, dated today. */
const srsFile = () =>
  [
    'sale_date,sale_time,receipt_no,line_no,item_code,item_name,quantity,unit_price,discount,net_amount,outlet',
    `${dmy},13:45,R-10234,1,CB-01,Chicken Burger,2,180,0,360,Main`,
    `${dmy},13:45,R-10234,2,CK-05,Chocolate Cake Slice,1,150,10,140,Main`,
  ].join('\r\n');

const importCsv = (text: string, extra: object = {}, token = boss) =>
  post('/api/v1/sales/import', token, { fileName: 'sales.csv', content: b64(text), ...extra });

const finished = async (foodItemId: string) =>
  (await db().finishedStock.findFirst({ where: { foodItemId } }))?.qty.toFixed() ?? '0';

/** PRD Part D: 20 burgers costing ৳2,300, 19 came out → ৳121.05 each. */
const makeBurgers = async () => {
  const c = await post('/api/v1/production', admin, {
    date: today,
    foodItemId: ids.burger,
    batches: '1',
    actualOutput: '19',
  });
  await post(`/api/v1/production/${c.body.data.id}/submit`, admin);
  const a = await post(`/api/v1/production/${c.body.data.id}/approve`, admin);
  expect(a.body.data.costs.totalCost).toBe('2300.00');
};

beforeEach(async () => {
  const { kitchen } = await resetDb();
  await createUser('admin');
  await createUser('boss', SYSTEM_ROLES.manager);
  await createUser('cook', SYSTEM_ROLES.kitchenStaff, { kitchenId: kitchen.id });
  admin = (await loginAs('admin')).token;
  boss = (await loginAs('boss')).token;
  cook = (await loginAs('cook')).token;
  const kg = (await db().unit.findUniqueOrThrow({ where: { symbol: 'kg' } })).id;
  const pc = (await db().unit.findUniqueOrThrow({ where: { symbol: 'pc' } })).id;
  const meat = await db().materialCategory.findUniqueOrThrow({ where: { name: 'Meat' } });
  const beef = await db().material.create({
    data: {
      code: 'BEEF',
      name: 'Patty mix',
      categoryId: meat.id,
      baseUnitId: kg,
      purchaseUnits: { create: [{ unitId: kg }] },
    },
  });
  const supplier = await db().supplier.create({ data: { name: 'Rahman Traders' } });
  const cat = await db().itemCategory.create({ data: { name: 'Fast food' } });
  const section = await db().section.findUniqueOrThrow({ where: { name: 'Restaurant' } });
  const burger = await db().foodItem.create({
    data: {
      code: 'CB-01',
      name: 'Chicken burger',
      categoryId: cat.id,
      sectionId: section.id,
      unitId: pc,
    },
  });
  const cake = await db().foodItem.create({
    data: {
      code: 'CAKE-SL',
      name: 'Chocolate cake slice',
      categoryId: cat.id,
      sectionId: section.id,
      unitId: pc,
    },
  });
  ids = { kg, burger: burger.id, cake: cake.id };
  const fixed = (name: string, value: string) =>
    db().extraCostType.create({
      data: { name, chargeMethod: 'fixed_per_batch', defaultValue: value },
    });
  const gas = await fixed('Gas and labour', '250');
  const pack = await fixed('Packaging', '100');
  const oil = await fixed('Oil share', '150');
  const p = await post('/api/v1/purchases', admin, {
    date: today,
    supplierId: supplier.id,
    lines: [{ materialId: beef.id, unitId: kg, qty: '50', unitPrice: '180' }],
  });
  await post(`/api/v1/purchases/${p.body.data.id}/submit`, admin);
  await post(`/api/v1/purchases/${p.body.data.id}/approve`, admin);
  const r = await post('/api/v1/recipes', admin, {
    foodItemId: burger.id,
    batchQty: '1',
    batchUnitId: kg,
    expectedOutput: '20',
    lines: [{ ingredientType: 'material', ingredientId: beef.id, qty: '10', unitId: kg }],
    extraCosts: [gas, pack, oil].map((t) => ({
      extraCostTypeId: t.id,
      value: t.defaultValue.toFixed(),
    })),
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  syncSettings.backoffMs = 1;
});

afterEach(() => setSalesAdapter(null));

describe('sales files (FR-SAL-02/04/05/09)', () => {
  it('AT-09: the same file imported twice → the second import skips every line', async () => {
    await makeBurgers();
    const first = await importCsv(srsFile());
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body.data).toMatchObject({
      status: 'completed',
      linesRead: 2,
      imported: 1,
      pendingMapping: 1,
      skipped: 0,
    });
    expect(await finished(ids.burger)).toBe('17');

    const preview = await post('/api/v1/sales/import/preview', boss, {
      fileName: 'sales.csv',
      content: b64(srsFile()),
    });
    expect(preview.body.data.counts).toMatchObject({ total: 2, duplicate: 2, new: 0 });

    const second = await importCsv(srsFile());
    expect(second.body.data).toMatchObject({
      linesRead: 2,
      imported: 0,
      skipped: 2,
      pendingMapping: 0,
    });
    expect(await finished(ids.burger)).toBe('17');
    expect(await db().salesLine.count()).toBe(2);
  });

  it('AT-10: an unknown item code waits for mapping, then imports when mapped', async () => {
    await makeBurgers();
    const run = (await importCsv(srsFile())).body.data;
    const unmapped = (await api().get('/api/v1/sales/unmapped').set(bearer(boss))).body.data;
    expect(unmapped).toEqual([
      expect.objectContaining({ externalCode: 'CK-05', lines: 1, netAmount: '140.00' }),
    ]);
    const note = await db().notification.findFirst({ where: { type: 'unmapped_items' } });
    expect(note?.link).toBe('/sales/mapping');

    const mapped = await post('/api/v1/sales/mappings', boss, {
      externalCode: 'CK-05',
      foodItemId: ids.cake,
    });
    expect(mapped.status, JSON.stringify(mapped.body)).toBe(201);
    expect(mapped.body.data.imported).toBe(1);
    expect((await api().get('/api/v1/sales/unmapped').set(bearer(boss))).body.data).toEqual([]);
    const after = (await api().get(`/api/v1/sales/runs/${run.id}`).set(bearer(boss))).body.data;
    expect(after).toMatchObject({ imported: 2, pendingMapping: 0, shortages: 1 });
    // No cake was made, so the sale is imported and flagged (FR-SAL-07).
    expect(after.lines.find((l: { itemCode: string }) => l.itemCode === 'CK-05')).toMatchObject({
      status: 'posted',
      shortageQty: '1',
    });
    expect(await finished(ids.cake)).toBe('0');

    // Next time the code maps on its own.
    const next = await importCsv(srsFile().replace(/R-10234/g, 'R-20000'));
    expect(next.body.data).toMatchObject({ imported: 2, pendingMapping: 0 });
  });

  it('FR-SAL-02/09: invalid rows are kept with their errors and can be downloaded', async () => {
    await makeBurgers();
    const res = await importCsv(
      `${srsFile()}\r\n31/02/2026,10:00,R-9,1,CB-01,Chicken Burger,two,180,0,360,Main`,
    );
    expect(res.body.data).toMatchObject({
      status: 'completed_with_errors',
      linesRead: 3,
      failed: 1,
    });
    expect(res.body.data.errorRows[0].rowNo).toBe(4);
    const csv = await api()
      .get(`/api/v1/sales/runs/${res.body.data.id}/errors.csv`)
      .set(bearer(boss));
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('R-9');
    expect(csv.text).toContain('sale_date ""31/02/2026"" is not a DD/MM/YYYY date');
  });

  it('NFR-05: the error file neutralises spreadsheet formulas', async () => {
    await makeBurgers();
    const res = await importCsv(
      `${srsFile()}\r\n31/02/2026,10:00,R-9,1,CB-01,=1+2,two,180,0,360,@SUM(A1)`,
    );
    const csv = await api()
      .get(`/api/v1/sales/runs/${res.body.data.id}/errors.csv`)
      .set(bearer(boss));
    expect(csv.text).toContain(",'=1+2,");
    expect(csv.text).toContain("'@SUM(A1)");
    expect(csv.text).not.toMatch(/,=1\+2,/);
  });

  it('SRS 8.2: other column names import with a saved column map; a missing column is refused', async () => {
    await makeBurgers();
    const file = ['Date,Bill,Code,Qty,Total', `${dmy},B-1,CB-01,3,540`].join('\n');
    const missing = await importCsv(file);
    expect(missing.body.code).toBe('MISSING_COLUMNS');
    const map = {
      sale_date: 'Date',
      receipt_no: 'Bill',
      item_code: 'Code',
      quantity: 'Qty',
      net_amount: 'Total',
    };
    const ok = await importCsv(file, { columnMap: map, saveMapAs: 'Old till' });
    expect(ok.body.data).toMatchObject({ imported: 1, failed: 0 });
    const maps = (await api().get('/api/v1/sales/column-mappings').set(bearer(boss))).body.data;
    expect(maps).toEqual([expect.objectContaining({ name: 'Old till', columnMap: map })]);
  });

  it('reads Excel files, including real date cells', async () => {
    await makeBurgers();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sales');
    ws.addRow(['sale_date', 'receipt_no', 'line_no', 'item_code', 'quantity', 'net_amount']);
    const [y, m, d] = today.split('-').map(Number) as [number, number, number];
    ws.addRow([new Date(Date.UTC(y, m - 1, d)), 'X-1', 1, 'CB-01', 4, 720]);
    const content = Buffer.from(await wb.xlsx.writeBuffer()).toString('base64');
    const res = await post('/api/v1/sales/import', boss, { fileName: 'sales.xlsx', content });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data).toMatchObject({ imported: 1, failed: 0 });
    expect(res.body.data.lines[0]).toMatchObject({
      saleDate: today,
      qty: '4',
      netAmount: '720.00',
    });
  });

  it('SRS 4.12: kitchen staff cannot see or import sales', async () => {
    expect((await api().get('/api/v1/sales/runs').set(bearer(cook))).status).toBe(403);
    expect((await importCsv(srsFile(), {}, cook)).status).toBe(403);
  });
});

describe('margin and stock (FR-SAL-03/07, BR-09/10)', () => {
  it('PRD Part D: 19 burgers sold at ৳180 → ৳3,420 sales, ৳1,120 margin (about 33%)', async () => {
    await makeBurgers();
    const res = await post('/api/v1/sales/manual', boss, {
      date: today,
      lines: [{ foodItemId: ids.burger, qty: '19', netAmount: '3420' }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.lines[0]).toMatchObject({ cogs: '2300.00', shortageQty: null });
    expect(await finished(ids.burger)).toBe('0');
    const row = (
      await api().get(`/api/v1/costing/breakdown?from=${today}&to=${today}`).set(bearer(admin))
    ).body.data.rows[0];
    expect(row).toMatchObject({
      sales: '3420.00',
      cogs: '2300.00',
      margin: '1120.00',
      marginPct: '32.7',
    });
    const sheet = (
      await api().get(`/api/v1/finished-stock/daily-sheet?date=${today}`).set(bearer(boss))
    ).body.data;
    expect(sheet.find((r: { item: { code: string } }) => r.item.code === 'CB-01').sold.qty).toBe(
      '19',
    );
  });

  it('BR-03/FR-SAL-08: one item over many lines takes the lots in file order, returns included', async () => {
    await makeBurgers(); // lot 1: 19 at ৳121.052632
    const c = await post('/api/v1/production', admin, {
      date: today,
      foodItemId: ids.burger,
      batches: '1',
      actualOutput: '10',
    });
    await post(`/api/v1/production/${c.body.data.id}/submit`, admin);
    await post(`/api/v1/production/${c.body.data.id}/approve`, admin); // lot 2: 10 at ৳230
    const res = await importCsv(
      [
        'sale_date,receipt_no,line_no,item_code,quantity,net_amount',
        `${dmy},R-1,1,CB-01,15,2700`,
        `${dmy},R-1,2,CAKE-SL,1,150`,
        `${dmy},R-2,1,CB-01,-2,-360`,
        `${dmy},R-3,1,CB-01,10,1800`,
        `${dmy},R-4,1,CB-01,5,900`,
      ].join('\r\n'),
    );
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data).toMatchObject({ imported: 5, shortages: 1 });
    const lines = res.body.data.lines as { receiptNo: string; cogs: string; shortageQty: string }[];
    expect(lines.map((l) => l.receiptNo)).toEqual(['R-1', 'R-1', 'R-2', 'R-3', 'R-4']);
    expect(lines.map((l) => l.cogs)).toEqual([
      '1815.79', // 15 from lot 1
      '0.00', // no cake made: all short, no cost yet
      '-460.00', // 2 back at the latest cost, ৳230, as a new lot
      '1864.21', // 4 from lot 1 + 6 from lot 2
      '1150.00', // 4 from lot 2 + 1 from the returned lot
    ]);
    expect(lines[1]!.shortageQty).toBe('1');
    expect(await finished(ids.burger)).toBe('1');
    // NFR-04: the ledger's last running balance equals current stock.
    const last = await db().finishedLedger.findFirstOrThrow({
      where: { foodItemId: ids.burger },
      orderBy: { id: 'desc' },
    });
    expect(last.balanceQty.toFixed()).toBe('1');
  });

  it('FR-SAL-07: selling more than is in stock is imported, flagged, and never makes stock negative', async () => {
    await makeBurgers();
    const res = await post('/api/v1/sales/manual', boss, {
      date: today,
      lines: [{ foodItemId: ids.burger, qty: '25', netAmount: '4500' }],
    });
    expect(res.body.data).toMatchObject({ imported: 1, shortages: 1 });
    expect(res.body.data.lines[0].shortageQty).toBe('6');
    expect(res.body.data.lines[0].cogs).toBe('3026.32'); // 25 × ৳121.052632
    expect(await finished(ids.burger)).toBe('0');
  });
});

describe('sales app sync (FR-SAL-01/05/08)', () => {
  const sale = (over: Partial<ExternalSaleLine>): ExternalSaleLine => ({
    saleId: 'S-1',
    lineNo: 1,
    saleAt: new Date().toISOString(),
    itemCode: 'CB-01',
    itemName: 'Chicken Burger',
    qty: '2',
    unitPrice: '180',
    discount: '0',
    netAmount: '360',
    outlet: 'Main',
    status: 'completed',
    ...over,
  });

  it('pulls sales, skips repeats from the overlap, and takes returns back into stock', async () => {
    await makeBurgers();
    expect((await post('/api/v1/sales/sync', boss)).body.code).toBe('NO_SALES_CONNECTION');
    const calls: Date[] = [];
    let lines = [sale({})];
    setSalesAdapter({
      name: 'Fake till',
      fetchSince: async (since) => {
        calls.push(since);
        return lines;
      },
    });
    const first = await post('/api/v1/sales/sync', boss);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body.data).toMatchObject({ source: 'api', status: 'completed', imported: 1 });
    expect(await finished(ids.burger)).toBe('17');

    lines = [sale({}), sale({ status: 'returned', qty: '1', netAmount: '180' })];
    const second = (await post('/api/v1/sales/sync', boss)).body.data;
    expect(second).toMatchObject({ imported: 1, skipped: 1 });
    expect(second.lines[0]).toMatchObject({ qty: '-1', netAmount: '-180.00' });
    expect(await finished(ids.burger)).toBe('18');
    // SRS 8.1: each run re-reads the 15 minutes before the previous sync.
    const firstRun = await db().salesImportRun.findFirstOrThrow({
      where: { id: first.body.data.id },
    });
    expect(firstRun.syncedUntil!.getTime() - calls[1]!.getTime()).toBe(15 * 60_000);
    const status = (await api().get('/api/v1/sales/sync').set(bearer(boss))).body.data;
    expect(status).toMatchObject({ connected: true, adapter: 'Fake till' });
  });

  it('marks the run failed after retries and raises an alert', async () => {
    let tries = 0;
    setSalesAdapter({
      name: 'Broken till',
      fetchSince: async () => {
        tries++;
        throw new Error('timeout');
      },
    });
    const res = (await post('/api/v1/sales/sync', boss)).body.data;
    expect(res.status).toBe('failed');
    expect(tries).toBe(4);
    expect(res.message).toContain('timeout');
    expect(await db().notification.count({ where: { type: 'import_failed' } })).toBeGreaterThan(0);
  });
});
