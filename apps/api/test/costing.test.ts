import { beforeEach, describe, expect, it } from 'vitest';
import { SYSTEM_ROLES } from '@jb/contracts';
import { monthOf, monthRange, previousMonth } from '@jb/domain';
import { todayDhaka } from '../src/lib/dates';
import { db } from '../src/lib/prisma';
import { api, bearer, createUser, loginAs, resetDb } from './helpers';

const today = todayDhaka();
const lastMonth = previousMonth(monthOf(new Date()));
const lastMonthDay = `${lastMonth}-15`;
let admin: string;
let boss: string;
let cook: string;
type Key =
  'kg' | 'pc' | 'beef' | 'oil' | 'supplier' | 'burger' | 'gas' | 'pack' | 'rent' | 'restaurant';
let ids: Record<Key, string>;

const post = (url: string, token: string, body: object = {}) =>
  api().post(url).set(bearer(token)).send(body);

const buy = async (materialId: string, qty: string, unitPrice: string, charges: unknown[] = []) => {
  const c = await post('/api/v1/purchases', admin, {
    date: today,
    supplierId: ids.supplier,
    lines: [{ materialId, unitId: ids.kg, qty, unitPrice }],
    charges,
  });
  await post(`/api/v1/purchases/${c.body.data.id}/submit`, admin);
  expect((await post(`/api/v1/purchases/${c.body.data.id}/approve`, admin)).status).toBe(200);
};

/** Admin makes and approves a burger production (Admin may back-date and approve own records). */
const produceBurgers = async (
  date: string,
  batches: string,
  output: string,
  oilBatchId: string | null,
) => {
  const c = await post('/api/v1/production', admin, {
    date,
    foodItemId: ids.burger,
    batches,
    actualOutput: output,
    oilBatchId,
  });
  expect(c.status, JSON.stringify(c.body)).toBe(201);
  await post(`/api/v1/production/${c.body.data.id}/submit`, admin);
  const a = await post(`/api/v1/production/${c.body.data.id}/approve`, admin);
  expect(a.status, JSON.stringify(a.body)).toBe(200);
  return a.body.data;
};

const openOil = async (qty: string) => {
  const c = await post('/api/v1/oil-batches', admin, { date: today, materialId: ids.oil, qty });
  await post(`/api/v1/oil-batches/${c.body.data.id}/submit`, admin);
  return (await post(`/api/v1/oil-batches/${c.body.data.id}/approve`, admin)).body.data
    .id as string;
};

beforeEach(async () => {
  const { kitchen } = await resetDb();
  await createUser('admin');
  await createUser('boss', SYSTEM_ROLES.manager);
  await createUser('cook', SYSTEM_ROLES.kitchenStaff, { kitchenId: kitchen.id });
  admin = (await loginAs('admin')).token;
  boss = (await loginAs('boss')).token;
  cook = (await loginAs('cook')).token;
  const unit = async (symbol: string) =>
    (await db().unit.findUniqueOrThrow({ where: { symbol } })).id;
  const kg = await unit('kg');
  const pc = await unit('pc');
  const meat = await db().materialCategory.findUniqueOrThrow({ where: { name: 'Meat' } });
  const oilCat = await db().materialCategory.findUniqueOrThrow({ where: { name: 'Oil' } });
  const beef = await db().material.create({
    data: {
      code: 'BEEF',
      name: 'Beef patty mix',
      categoryId: meat.id,
      baseUnitId: kg,
      purchaseUnits: { create: [{ unitId: kg }] },
    },
  });
  const oil = await db().material.create({
    data: {
      code: 'OIL',
      name: 'Frying oil',
      categoryId: oilCat.id,
      baseUnitId: kg,
      isReusable: true,
      purchaseUnits: { create: [{ unitId: kg }] },
    },
  });
  const supplier = await db().supplier.create({ data: { name: 'Rahman Traders' } });
  const restaurant = await db().section.findUniqueOrThrow({ where: { name: 'Restaurant' } });
  const cat = await db().itemCategory.create({ data: { name: 'Burgers' } });
  const burger = await db().foodItem.create({
    data: {
      code: 'CB-01',
      name: 'Chicken burger',
      categoryId: cat.id,
      sectionId: restaurant.id,
      unitId: pc,
      weightPerUnitKg: '0.25',
    },
  });
  const gas = await db().extraCostType.create({
    data: { name: 'Gas and labour', chargeMethod: 'fixed_per_batch', defaultValue: '250' },
  });
  const pack = await db().extraCostType.create({
    data: { name: 'Packaging', chargeMethod: 'fixed_per_batch', defaultValue: '100' },
  });
  const rent = await db().extraCostType.create({
    data: {
      name: 'Rent',
      chargeMethod: 'monthly_spread',
      defaultValue: '1000',
      sections: { create: [{ sectionId: restaurant.id }] },
    },
  });
  ids = {
    kg,
    pc,
    beef: beef.id,
    oil: oil.id,
    supplier: supplier.id,
    burger: burger.id,
    gas: gas.id,
    pack: pack.id,
    rent: rent.id,
    restaurant: restaurant.id,
  };
  // ৳170/kg + ৳100 transport on 10 kg → landed ৳180/kg.
  await buy(ids.beef, '30', '170', [{ kind: 'transport', amount: '300' }]);
  await buy(ids.oil, '2', '150');
  const r = await post('/api/v1/recipes', admin, {
    foodItemId: ids.burger,
    batchQty: '1',
    batchUnitId: kg,
    expectedOutput: '20',
    lines: [
      { ingredientType: 'material', ingredientId: ids.beef, qty: '10', unitId: kg },
      {
        ingredientType: 'material',
        ingredientId: ids.oil,
        qty: '0.5',
        unitId: kg,
        fromOilBatch: true,
      },
    ],
    extraCosts: [
      { extraCostTypeId: ids.gas, value: '250' },
      { extraCostTypeId: ids.pack, value: '100' },
    ],
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
});

describe('cost breakdown (FR-CST-01/04/05)', () => {
  it('PRD Part D: 20 burgers, ৳1,800 + ৳150 oil + ৳250 gas and labour + ৳100 packaging = ৳2,300; 19 made → ৳121.05', async () => {
    const batch = await openOil('1');
    const p = await produceBurgers(today, '1', '19', batch);
    expect(p.estimatedCost).toBe('2225.00'); // 1,800 + 0.5 kg oil at ৳150 + 350 extras
    const closed = await post(`/api/v1/oil-batches/${batch}/close`, admin, {
      remainingQty: '0',
      remainingAction: 'discard',
      splitMethod: 'output_weight',
    });
    expect(closed.body.data.status).toBe('closed');

    const res = await api()
      .get(`/api/v1/costing/breakdown?from=${today}&to=${today}&groupBy=item`)
      .set(bearer(admin));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.rows).toHaveLength(1);
    expect(res.body.data.rows[0]).toMatchObject({
      label: 'Chicken burger',
      unit: 'pc',
      productions: 1,
      provisional: 0,
      output: '19',
      purchasePrice: '1700.00',
      purchaseCharges: '100.00',
      materialCost: '1800.00',
      oilCost: '150.00',
      extraCost: '350.00',
      totalCost: '2300.00',
      unitCost: '121.0526',
      sales: null,
    });
    // FR-CST-05: actual ৳2,300 against the recipe estimate ৳2,225 (oil came in above the estimate).
    const v = (
      await api().get(`/api/v1/costing/variance?from=${today}&to=${today}`).set(bearer(boss))
    ).body.data;
    expect(v[0]).toMatchObject({
      estimatedCost: '2225.00',
      totalCost: '2300.00',
      costVariance: '75.00',
      outputVariance: '-1',
      yieldPct: '95',
    });
  });

  it('counts waste and staff meals separately (BR-11) and refuses kitchen staff (reports)', async () => {
    await produceBurgers(today, '1', '20', await openOil('1'));
    const actions = await db().leftoverAction.findMany();
    const id = (name: string) => actions.find((a) => a.name === name)!.id;
    await post('/api/v1/leftovers', admin, {
      date: today,
      foodItemId: ids.burger,
      qty: '2',
      actionId: id('Waste'),
    });
    await post('/api/v1/leftovers', admin, {
      date: today,
      foodItemId: ids.burger,
      qty: '1',
      actionId: id('Staff meal'),
    });
    const row = (
      await api()
        .get(`/api/v1/costing/breakdown?from=${today}&to=${today}&groupBy=section`)
        .set(bearer(admin))
    ).body.data.rows[0];
    expect(row.label).toBe('Restaurant');
    expect(row.output).toBeNull();
    expect(row.provisional).toBe(1);
    // provisional cost ৳2,150 ÷ 20 = ৳107.50 each
    expect([row.wasteCost, row.staffMealCost]).toEqual(['215.00', '107.50']);
    expect(
      (await api().get(`/api/v1/costing/breakdown?from=${today}&to=${today}`).set(bearer(cook)))
        .status,
    ).toBe(403);
  });
});

describe('month-end spreading (FR-CST-03, BR-08)', () => {
  it('spreads a monthly amount by material cost, re-costs, runs once, and estimates the next month', async () => {
    const big = await produceBurgers(lastMonthDay, '1', '20', await openOil('1'));
    const small = await produceBurgers(
      lastMonthDay,
      '0.5',
      '10',
      (await api().get('/api/v1/oil-batches?status=open').set(bearer(admin))).body.data[0].id,
    );
    expect([big.costs.materialCost, small.costs.materialCost]).toEqual(['1800.00', '900.00']);

    expect((await post('/api/v1/costing/month-end', boss, { month: lastMonth })).status).toBe(403);
    const notYet = await post('/api/v1/costing/month-end', admin, { month: monthOf(new Date()) });
    expect(notYet.body.code).toBe('MONTH_NOT_ENDED');

    const run = await post('/api/v1/costing/month-end', admin, {
      month: lastMonth,
      amounts: [{ extraCostTypeId: ids.rent, amount: '900' }],
    });
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    expect(run.body.data.types[0].spread).toMatchObject({
      amount: '900.00',
      basisTotal: '2700.00',
      productionCount: 2,
    });

    const after = (await api().get(`/api/v1/production/${big.id}`).set(bearer(admin))).body.data;
    expect(after.costs.extraCost).toBe('950.00'); // 350 per batch + 600 rent (1,800 / 2,700 of 900)
    expect(
      after.extraCosts.map((x: { method: string; amount: string }) => [x.method, x.amount]),
    ).toContainEqual(['monthly_spread', '600.00']);
    const lot = await db().finishedLot.findFirstOrThrow({ where: { productionId: big.id } });
    expect(lot.unitCost.toFixed()).toBe(after.unitCost);

    await post('/api/v1/costing/month-end', admin, { month: lastMonth });
    expect(await db().monthlySpread.count()).toBe(1);

    // FR-CST-03: this month is not spread yet → estimate at last month's rate (900 / 2,700 per ৳ material).
    await produceBurgers(
      today,
      '1',
      '20',
      (await api().get('/api/v1/oil-batches?status=open').set(bearer(admin))).body.data[0].id,
    );
    const { from, to } = monthRange(monthOf(new Date()));
    const est = (
      await api().get(`/api/v1/costing/breakdown?from=${from}&to=${to}`).set(bearer(admin))
    ).body.data.rows[0];
    expect(est.monthlyEstimate).toBe('600.00');
    expect(est.monthlyCost).toBe('0.00');
  });

  it('the worker runs the month end with its token only', async () => {
    expect((await api().post('/api/v1/internal/month-end').send({})).status).toBe(401);
    process.env.WORKER_TOKEN = 'test-worker-token-0123456789';
    const bad = await api()
      .post('/api/v1/internal/month-end')
      .set('x-worker-token', 'wrong-token-0123456789-xx')
      .send({});
    expect(bad.status).toBe(401);
    const ok = await api()
      .post('/api/v1/internal/month-end')
      .set('x-worker-token', 'test-worker-token-0123456789')
      .send({});
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.data.month).toBe(lastMonth);
    expect(ok.body.data.types[0].spread).toMatchObject({
      productionCount: 0,
      unallocated: '1000.00',
      runBy: null,
    });
    // Vercel Cron: GET with the token as a bearer (running again for the same month is safe).
    expect(
      (
        await api()
          .get('/api/v1/internal/month-end')
          .set('authorization', 'Bearer wrong-token-0123456789-xx')
      ).status,
    ).toBe(401);
    const cron = await api()
      .get('/api/v1/internal/month-end')
      .set('authorization', 'Bearer test-worker-token-0123456789');
    expect(cron.status, JSON.stringify(cron.body)).toBe(200);
    expect(cron.body.data.month).toBe(lastMonth);
    delete process.env.WORKER_TOKEN;
  });
});
