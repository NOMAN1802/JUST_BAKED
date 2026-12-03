import { beforeEach, describe, expect, it } from 'vitest';
import { SYSTEM_ROLES } from '@jb/contracts';
import { todayDhaka } from '../src/lib/dates';
import { db } from '../src/lib/prisma';
import { api, bearer, createUser, loginAs, resetDb } from './helpers';

const today = todayDhaka();
let admin: string;
let boss: string;
let store: string;
let cook: string;
let restaurant: string;
let bakery: string;

const get = (url: string, token: string) => api().get(url).set(bearer(token));
const post = (url: string, token: string, body: object = {}) =>
  api().post(url).set(bearer(token)).send(body);
const q = `from=${today}&to=${today}`;
const binary = (url: string, token: string) =>
  get(url, token)
    .buffer(true)
    .parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });

beforeEach(async () => {
  const { kitchen } = await resetDb();
  await createUser('admin');
  await createUser('boss', SYSTEM_ROLES.manager);
  await createUser('store', SYSTEM_ROLES.storeKeeper);
  await createUser('cook', SYSTEM_ROLES.kitchenStaff, { kitchenId: kitchen.id });
  admin = (await loginAs('admin')).token;
  boss = (await loginAs('boss')).token;
  store = (await loginAs('store')).token;
  cook = (await loginAs('cook')).token;

  const kg = (await db().unit.findUniqueOrThrow({ where: { symbol: 'kg' } })).id;
  const pc = (await db().unit.findUniqueOrThrow({ where: { symbol: 'pc' } })).id;
  const cat = await db().materialCategory.findUniqueOrThrow({ where: { name: 'Dry goods' } });
  const flour = await db().material.create({
    data: {
      code: 'FLOUR',
      name: 'Flour',
      categoryId: cat.id,
      baseUnitId: kg,
      purchaseUnits: { create: [{ unitId: kg }] },
    },
  });
  const supplier = await db().supplier.create({ data: { name: 'Rahman Traders' } });
  restaurant = (await db().section.findUniqueOrThrow({ where: { name: 'Restaurant' } })).id;
  bakery = (await db().section.findUniqueOrThrow({ where: { name: 'Bakery' } })).id;
  const icat = await db().itemCategory.create({ data: { name: 'Bread' } });
  const bun = await db().foodItem.create({
    data: { code: 'BUN', name: 'Bun', categoryId: icat.id, sectionId: bakery, unitId: pc },
  });

  const p = await post('/api/v1/purchases', admin, {
    date: today,
    supplierId: supplier.id,
    lines: [{ materialId: flour.id, unitId: kg, qty: '10', unitPrice: '60' }],
    charges: [{ kind: 'transport', amount: '40' }],
  });
  await post(`/api/v1/purchases/${p.body.data.id}/submit`, admin);
  await post(`/api/v1/purchases/${p.body.data.id}/approve`, admin);
  await post('/api/v1/recipes', admin, {
    foodItemId: bun.id,
    batchQty: '1',
    batchUnitId: kg,
    expectedOutput: '20',
    lines: [{ ingredientType: 'material', ingredientId: flour.id, qty: '2', unitId: kg }],
  });
  const pr = await post('/api/v1/production', admin, {
    date: today,
    foodItemId: bun.id,
    batches: '1',
    actualOutput: '20',
  });
  await post(`/api/v1/production/${pr.body.data.id}/submit`, admin);
  await post(`/api/v1/production/${pr.body.data.id}/approve`, admin);
  await post('/api/v1/sales/manual', admin, {
    date: today,
    lines: [{ foodItemId: bun.id, qty: '10', netAmount: '200' }],
  });
});

describe('report access (SRS 4.12, AT-12)', () => {
  it('AT-12: kitchen staff are denied reports and the dashboard', async () => {
    expect((await get('/api/v1/reports', cook)).status).toBe(403);
    expect((await get(`/api/v1/reports/production?${q}`, cook)).status).toBe(403);
    expect((await get(`/api/v1/reports/dashboard?${q}`, cook)).status).toBe(403);
  });

  it('limits each role to its report categories', async () => {
    const cats = async (t: string) =>
      new Set(
        (await get('/api/v1/reports', t)).body.data.map((r: { category: string }) => r.category),
      );
    expect(await cats(admin)).toEqual(
      new Set(['purchase', 'stock', 'production', 'costing', 'sales']),
    );
    expect(await cats(boss)).toEqual(new Set(['stock', 'production']));
    expect(await cats(store)).toEqual(new Set(['stock']));
    expect((await get(`/api/v1/reports/purchases?${q}`, boss)).status).toBe(403);
    expect((await get(`/api/v1/reports/production?${q}`, store)).status).toBe(403);
    expect((await get(`/api/v1/reports/production?${q}`, boss)).status).toBe(200);
    expect((await get(`/api/v1/reports/nope?${q}`, admin)).status).toBe(404);
  });
});

describe('kitchen scope (FR-USR-04)', () => {
  it('a kitchen-restricted role with report access sees only its own kitchen', async () => {
    const role = await post('/api/v1/roles', admin, {
      name: 'Kitchen lead',
      restrictToOwnKitchen: true,
      permissions: ['reports:view', 'production:view', 'dashboard:view'],
    });
    expect(role.status).toBe(201);
    const home = await db().kitchen.findFirstOrThrow();
    const other = await db().kitchen.create({
      data: { code: 'K2', name: 'Second kitchen', branchId: home.branchId },
    });
    const lead0 = await createUser('lead', SYSTEM_ROLES.manager, { kitchenId: other.id });
    await db().user.update({ where: { id: lead0.id }, data: { roleId: role.body.data.id } });
    const lead = (await loginAs('lead')).token;

    const all = (await get(`/api/v1/reports/production?${q}`, admin)).body.data;
    expect(all.rows.length).toBeGreaterThan(0);
    // Asking for the other kitchen does not help: the server forces the user's own.
    const own = await get(`/api/v1/reports/production?${q}&kitchenId=${home.id}`, lead);
    expect(own.status).toBe(200);
    expect(own.body.data.rows).toEqual([]);
    const variance = await get(`/api/v1/costing/variance?${q}`, lead);
    expect(variance.body.data).toEqual([]);
    expect((await get(`/api/v1/costing/variance?${q}`, admin)).body.data.length).toBe(1);
  });
});

describe('report content and files (FR-RPT-01..08)', () => {
  it('FR-RPT-01: purchases with landed value and a total', async () => {
    const r = (await get(`/api/v1/reports/purchases?${q}`, admin)).body.data;
    expect(r.rows).toEqual([
      expect.objectContaining({
        supplier: 'Rahman Traders',
        material: 'Flour',
        qty: '10',
        landed: '64.0000',
        value: '640.00',
      }),
    ]);
    expect(r.totals).toMatchObject({ value: '640.00' });
    expect(r.filters[0]).toMatchObject({ label: 'Dates' });
  });

  it('FR-RPT-02/03/07: stock value, production and sales margin, with filters', async () => {
    const stock = (await get(`/api/v1/reports/stock-value?${q}`, store)).body.data;
    expect(stock.rows[0]).toMatchObject({ code: 'FLOUR', qty: '8', value: '512.00' });
    const prod = (await get(`/api/v1/reports/production?${q}&sectionId=${bakery}`, boss)).body.data;
    expect(prod.rows[0]).toMatchObject({
      item: 'Bun',
      actual: '20',
      total: '128.00',
      unitCost: '6.4000',
      cost: 'Final',
    });
    expect(prod.filters).toContainEqual({ label: 'Section', value: 'Bakery' });
    expect(
      (await get(`/api/v1/reports/production?${q}&sectionId=${restaurant}`, boss)).body.data.rows,
    ).toEqual([]);
    const sales = (await get(`/api/v1/reports/sales-margin?${q}`, admin)).body.data;
    expect(sales.rows[0]).toMatchObject({
      label: 'Bun',
      sales: '200.00',
      cogs: '64.00',
      margin: '136.00',
      pct: '68',
    });
  });

  it('FR-RPT-08: exports Excel and A4 PDF', async () => {
    const xlsx = await binary(`/api/v1/reports/purchases/export?${q}&format=xlsx`, admin);
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml');
    expect((xlsx.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    const pdf = await binary(`/api/v1/reports/stock-value/export?${q}&format=pdf`, store);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect(pdf.headers['content-disposition']).toContain('stock-value');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });
});

describe('dashboard (FR-DSH-01..04)', () => {
  it('shows the period and today, the daily series and alerts, and filters by section', async () => {
    const d = (await get(`/api/v1/reports/dashboard?${q}`, admin)).body.data;
    expect(d.period).toMatchObject({
      purchase: '640.00',
      productionCost: '128.00',
      sales: '200.00',
      grossMargin: '136.00',
      marginPct: '68',
    });
    expect(d.today).toEqual(d.period);
    expect(d.stockValue).toEqual({ materials: '512.00', finished: '64.00' });
    expect(d.daily).toEqual([
      expect.objectContaining({
        date: today,
        sales: '200.00',
        productionCost: '128.00',
        margin: '136.00',
      }),
    ]);
    expect(d.purchaseByCategory).toEqual([{ label: 'Dry goods', value: '640.00' }]);
    expect(d.productionBySection).toEqual([{ label: 'Bakery', value: '128.00' }]);
    expect(d.topItems[0]).toMatchObject({ label: 'Bun', margin: '136.00' });
    expect(d.alerts).toMatchObject({ pendingApprovals: 0, unmappedSales: 0, oldOilBatches: [] });

    const other = (await get(`/api/v1/reports/dashboard?${q}&sectionId=${restaurant}`, admin)).body
      .data;
    expect(other.period).toMatchObject({
      productionCost: '0.00',
      sales: '0.00',
      grossMargin: null,
    });
    expect((await get(`/api/v1/reports/dashboard?${q}`, store)).status).toBe(403);
  });
});
