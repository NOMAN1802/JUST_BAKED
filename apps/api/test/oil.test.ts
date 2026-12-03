import { beforeEach, describe, expect, it } from 'vitest';
import { SYSTEM_ROLES } from '@jb/contracts';
import { todayDhaka } from '../src/lib/dates';
import { db } from '../src/lib/prisma';
import { api, bearer, createUser, loginAs, resetDb } from './helpers';

const today = todayDhaka();
let admin: string;
let store: string;
let boss: string;
let cook: string;
type Key =
  | 'kg'
  | 'pc'
  | 'oil'
  | 'flour'
  | 'supplier'
  | 'fast'
  | 'lunch'
  | 'cake'
  | 'crumbs'
  | 'waste'
  | 'meal'
  | 'keep'
  | 'convert';
let ids: Record<Key, string>;

const buy = async (materialId: string, qty: string, unitPrice: string) => {
  const c = await api()
    .post('/api/v1/purchases')
    .set(bearer(store))
    .send({
      date: today,
      supplierId: ids.supplier,
      lines: [{ materialId, unitId: ids.kg, qty, unitPrice }],
    });
  await api().post(`/api/v1/purchases/${c.body.data.id}/submit`).set(bearer(store));
  expect(
    (await api().post(`/api/v1/purchases/${c.body.data.id}/approve`).set(bearer(boss))).status,
  ).toBe(200);
};

const recipe = (foodItemId: string, lines: unknown[], expectedOutput = '1') =>
  api()
    .post('/api/v1/recipes')
    .set(bearer(admin))
    .send({ foodItemId, batchQty: '1', batchUnitId: ids.kg, expectedOutput, lines });

/** Opens an oil batch: cook creates and submits, manager approves. */
const openBatch = async (qty: string) => {
  const c = await api()
    .post('/api/v1/oil-batches')
    .set(bearer(cook))
    .send({ date: today, materialId: ids.oil, qty });
  expect(c.status, JSON.stringify(c.body)).toBe(201);
  expect(
    (await api().post(`/api/v1/oil-batches/${c.body.data.id}/submit`).set(bearer(cook))).status,
  ).toBe(200);
  const a = await api().post(`/api/v1/oil-batches/${c.body.data.id}/approve`).set(bearer(boss));
  expect(a.status, JSON.stringify(a.body)).toBe(200);
  return a.body.data;
};

/** Produces an item with an oil-batch line: cook enters and submits, manager approves. */
const produce = async (
  foodItemId: string,
  batches: string,
  oilBatchId: string | null,
  approve = true,
) => {
  const c = await api()
    .post('/api/v1/production')
    .set(bearer(cook))
    .send({ date: today, foodItemId, batches, actualOutput: batches, oilBatchId });
  expect(c.status, JSON.stringify(c.body)).toBe(201);
  const sub = await api().post(`/api/v1/production/${c.body.data.id}/submit`).set(bearer(cook));
  if (!approve) return { id: c.body.data.id as string, submit: sub };
  expect(sub.status, JSON.stringify(sub.body)).toBe(200);
  const a = await api().post(`/api/v1/production/${c.body.data.id}/approve`).set(bearer(boss));
  expect(a.status, JSON.stringify(a.body)).toBe(200);
  return { id: c.body.data.id as string, dto: a.body.data };
};

const close = (id: string, body: Record<string, unknown>, token = cook) =>
  api()
    .post(`/api/v1/oil-batches/${id}/close`)
    .set(bearer(token))
    .send({ shares: [], ...body });

const production = async (id: string) =>
  (await api().get(`/api/v1/production/${id}`).set(bearer(boss))).body.data;
const itemStock = async (foodItemId: string) => {
  const r = await db().finishedStock.findFirst({ where: { foodItemId } });
  return { qty: r?.qty.toFixed() ?? '0', value: r?.value.toFixed(2) ?? '0.00' };
};

beforeEach(async () => {
  const { kitchen } = await resetDb();
  await createUser('admin');
  await createUser('store', SYSTEM_ROLES.storeKeeper);
  await createUser('boss', SYSTEM_ROLES.manager);
  await createUser('cook', SYSTEM_ROLES.kitchenStaff, { kitchenId: kitchen.id });
  admin = (await loginAs('admin')).token;
  store = (await loginAs('store')).token;
  boss = (await loginAs('boss')).token;
  cook = (await loginAs('cook')).token;
  const unit = async (symbol: string) =>
    (await db().unit.findUniqueOrThrow({ where: { symbol } })).id;
  const kg = await unit('kg');
  const pc = await unit('pc');
  const dry = await db().materialCategory.findUniqueOrThrow({ where: { name: 'Dry goods' } });
  const oilCat = await db().materialCategory.findUniqueOrThrow({ where: { name: 'Oil' } });
  const mat = (code: string, name: string, categoryId: string, isReusable: boolean) =>
    db().material.create({
      data: {
        code,
        name,
        categoryId,
        baseUnitId: kg,
        isReusable,
        purchaseUnits: { create: [{ unitId: kg }] },
      },
    });
  const oil = await mat('OIL', 'Frying oil', oilCat.id, true);
  const flour = await mat('FLOUR', 'Flour', dry.id, false);
  const supplier = await db().supplier.create({ data: { name: 'Rahman Traders' } });
  const cat = await db().itemCategory.create({ data: { name: 'Hot food' } });
  const section = await db().section.findUniqueOrThrow({ where: { name: 'Restaurant' } });
  const item = (code: string, name: string, unitId: string, isPrepared = false) =>
    db().foodItem.create({
      data: { code, name, categoryId: cat.id, sectionId: section.id, unitId, isPrepared },
    });
  const fast = await item('FAST', 'Fast food', kg);
  const lunch = await item('LUNCH', 'Lunch', kg);
  const cake = await item('CAKE', 'Cake', pc);
  const crumbs = await item('CRUMBS', 'Cake crumbs', kg, true);
  const action = async (name: string) =>
    (await db().leftoverAction.findUniqueOrThrow({ where: { name } })).id;
  ids = {
    kg,
    pc,
    oil: oil.id,
    flour: flour.id,
    supplier: supplier.id,
    fast: fast.id,
    lunch: lunch.id,
    cake: cake.id,
    crumbs: crumbs.id,
    waste: await action('Waste'),
    meal: await action('Staff meal'),
    keep: await action('Keep for tomorrow'),
    convert: await action('Turn into another item'),
  };
  await buy(ids.oil, '20', '200');
  await buy(ids.flour, '100', '50');
  const fried = (foodItemId: string) =>
    recipe(foodItemId, [
      { ingredientType: 'material', ingredientId: ids.flour, qty: '1', unitId: kg },
      {
        ingredientType: 'material',
        ingredientId: ids.oil,
        qty: '0.1',
        unitId: kg,
        fromOilBatch: true,
      },
    ]);
  expect((await fried(ids.fast)).status).toBe(201);
  expect((await fried(ids.lunch)).status).toBe(201);
});

describe('oil batches (FR-OIL)', () => {
  it('FR-OIL-01: stock leaves the store only when the Manager approves the batch', async () => {
    const c = await api()
      .post('/api/v1/oil-batches')
      .set(bearer(cook))
      .send({ date: today, materialId: ids.oil, qty: '10' });
    await api().post(`/api/v1/oil-batches/${c.body.data.id}/submit`).set(bearer(cook));
    expect(
      (await db().materialStock.findFirst({ where: { materialId: ids.oil } }))!.qty.toFixed(),
    ).toBe('20');
    expect(
      (await api().post(`/api/v1/oil-batches/${c.body.data.id}/approve`).set(bearer(cook))).status,
    ).toBe(403);
    const b = await openBatch('10');
    expect(b).toMatchObject({
      status: 'open',
      issuedQty: '10',
      issuedCost: '2000.00',
      avgUnitCost: '200',
    });
    expect(
      (await db().materialStock.findFirst({ where: { materialId: ids.oil } }))!.qty.toFixed(),
    ).toBe('10');
    const opts = (await api().get('/api/v1/oil-batches/options').set(bearer(cook))).body.data;
    expect(opts.materials).toEqual([expect.objectContaining({ code: 'OIL', inStock: '10' })]);
    const flourOnly = await api()
      .post('/api/v1/oil-batches')
      .set(bearer(cook))
      .send({ date: today, materialId: ids.flour, qty: '1' });
    expect(flourOnly.body.code).toBe('NOT_REUSABLE');
  });

  it('AT-05: by output weight → B ৳1,600; fast food ৳400, lunch ৳1,200; new batch 2 kg at ৳200/kg', async () => {
    const b = await openBatch('10');
    const fast = await produce(ids.fast, '5', b.id);
    const lunch = await produce(ids.lunch, '15', b.id);
    expect(fast.dto.costStatus).toBe('provisional');
    expect(fast.dto.oilBatch.number).toBe(b.number);
    const before = await itemStock(ids.fast);

    const res = await close(b.id, {
      remainingQty: '2',
      remainingAction: 'carry_forward',
      splitMethod: 'output_weight',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'closed', netCost: '1600.00' });
    expect(res.body.data.links.map((l: { allocatedCost: string }) => l.allocatedCost)).toEqual([
      '400.00',
      '1200.00',
    ]);

    const f = await production(fast.id);
    expect(f.costStatus).toBe('final');
    expect(f.costs.oilCost).toBe('400.00');
    expect(f.costs.totalCost).toBe('650.00'); // 5 kg flour × 50 + 400 oil
    expect(f.unitCost).toBe('130');
    // FR-CST-02: what is still in stock is restated at the final cost.
    expect(await itemStock(ids.fast)).toEqual({
      qty: '5',
      value: (Number(before.value) + 400).toFixed(2),
    });
    expect((await production(lunch.id)).costs.oilCost).toBe('1200.00');

    const next = await api()
      .get(`/api/v1/oil-batches/${res.body.data.carriedTo.id}`)
      .set(bearer(cook));
    expect(next.body.data).toMatchObject({
      status: 'open',
      issuedQty: '2',
      issuedCost: '400.00',
      avgUnitCost: '200',
    });
    expect(next.body.data.carriedFrom.number).toBe(b.number);
  });

  it('AT-06: staff estimate 30% / 70% → fast food ৳480, lunch ৳1,120', async () => {
    const b = await openBatch('10');
    const fast = await produce(ids.fast, '5', b.id);
    const lunch = await produce(ids.lunch, '15', b.id);
    const bad = await close(b.id, {
      remainingQty: '2',
      remainingAction: 'carry_forward',
      splitMethod: 'staff_estimate',
      shares: [
        { productionId: fast.id, sharePct: '30' },
        { productionId: lunch.id, sharePct: '60' },
      ],
    });
    expect(bad.body.code).toBe('SHARES_NOT_100');
    const res = await close(b.id, {
      remainingQty: '2',
      remainingAction: 'carry_forward',
      splitMethod: 'staff_estimate',
      shares: [
        { productionId: fast.id, sharePct: '30' },
        { productionId: lunch.id, sharePct: '70' },
      ],
    });
    expect(res.body.data.links.map((l: { allocatedCost: string }) => l.allocatedCost)).toEqual([
      '480.00',
      '1120.00',
    ]);
  });

  it('FR-OIL-03/04: top-ups add cost; discarding leftovers needs the Manager and stays in B', async () => {
    const b = await openBatch('10');
    await produce(ids.fast, '5', b.id);
    const t = await api()
      .post(`/api/v1/oil-batches/${b.id}/top-ups`)
      .set(bearer(cook))
      .send({ qty: '2' });
    expect(t.status).toBe(201);
    const pending = await close(b.id, {
      remainingQty: '0',
      remainingAction: 'discard',
      splitMethod: 'output_weight',
    });
    expect(pending.body.code).toBe('PENDING_TOP_UP');
    const issue = t.body.data.issues.find((i: { kind: string }) => i.kind === 'top_up');
    const ok = await api()
      .post(`/api/v1/oil-batches/${b.id}/top-ups/${issue.id}/approve`)
      .set(bearer(boss));
    expect(ok.body.data).toMatchObject({ issuedQty: '12', issuedCost: '2400.00' });

    const noReason = await close(b.id, {
      remainingQty: '3',
      remainingAction: 'discard',
      splitMethod: 'output_weight',
    });
    expect(noReason.status).toBe(400);
    const asked = await close(b.id, {
      remainingQty: '3',
      remainingAction: 'discard',
      discardReason: 'Burnt',
      splitMethod: 'output_weight',
    });
    expect(asked.body.data.status).toBe('closing');
    expect(
      (await api().post(`/api/v1/oil-batches/${b.id}/close/approve`).set(bearer(cook))).status,
    ).toBe(403);
    const inbox = (await api().get('/api/v1/approvals').set(bearer(boss))).body.data;
    expect(inbox.map((i: { kind: string }) => i.kind)).toContain('oil_close');
    // Only "approve" or "reject": anything else is refused, not taken as a rejection.
    expect(
      (await api().post(`/api/v1/oil-batches/${b.id}/close/maybe`).set(bearer(boss))).status,
    ).toBe(404);
    const done = await api().post(`/api/v1/oil-batches/${b.id}/close/approve`).set(bearer(boss));
    expect(done.body.data).toMatchObject({ status: 'closed', netCost: '2400.00' });
    expect(done.body.data.links[0].allocatedCost).toBe('2400.00');
  });

  it('FR-OIL-04: leftover oil returned to store comes back at the batch cost', async () => {
    const b = await openBatch('10');
    await produce(ids.fast, '5', b.id);
    const res = await close(b.id, {
      remainingQty: '4',
      remainingAction: 'return_to_stock',
      splitMethod: 'output_weight',
    });
    expect(res.body.data).toMatchObject({ status: 'closed', netCost: '1200.00' });
    const lot = await db().stockLot.findFirstOrThrow({
      where: { materialId: ids.oil, source: 'return' },
    });
    expect([lot.qtyIn.toFixed(), lot.unitCost.toFixed()]).toEqual(['4', '200']);
    expect(
      (await db().materialStock.findFirst({ where: { materialId: ids.oil } }))!.qty.toFixed(),
    ).toBe('14');
  });

  it('FR-PRD-05: oil-batch lines need an open batch; a closed batch blocks approval and reversal', async () => {
    const none = await produce(ids.fast, '1', null, false);
    expect(none.submit!.body.code).toBe('NO_OIL_BATCH');
    const b = await openBatch('5');
    const waiting = await produce(ids.fast, '1', b.id, false);
    expect(waiting.submit!.status).toBe(200);
    const blocked = await close(b.id, {
      remainingQty: '0',
      remainingAction: 'discard',
      splitMethod: 'output_weight',
    });
    expect(blocked.body.code).toBe('PENDING_PRODUCTIONS');
    await api().post(`/api/v1/production/${waiting.id}/approve`).set(bearer(boss));
    expect(
      (
        await close(b.id, {
          remainingQty: '0',
          remainingAction: 'discard',
          splitMethod: 'output_weight',
        })
      ).body.data.status,
    ).toBe('closed');
    const reverse = await api()
      .post(`/api/v1/production/${waiting.id}/reverse`)
      .set(bearer(admin))
      .send({ reason: 'Testing it' });
    expect(reverse.body.code).toBe('BATCH_CLOSED');
    const late = await api()
      .post('/api/v1/production')
      .set(bearer(cook))
      .send({
        date: today,
        foodItemId: ids.fast,
        batches: '1',
        actualOutput: '1',
        oilBatchId: b.id,
      });
    expect(late.body.code).toBe('BATCH_NOT_OPEN');
  });
});

describe('leftovers (FR-LFT)', () => {
  /** 10 cakes at ৳10 each (1 kg flour at ৳50 + ৳50 more flour → total ৳100). */
  const bakeCakes = async () => {
    await recipe(
      ids.cake,
      [{ ingredientType: 'material', ingredientId: ids.flour, qty: '2', unitId: ids.kg }],
      '10',
    );
    const c = await api()
      .post('/api/v1/production')
      .set(bearer(cook))
      .send({ date: today, foodItemId: ids.cake, batches: '1', actualOutput: '10' });
    await api().post(`/api/v1/production/${c.body.data.id}/submit`).set(bearer(cook));
    await api().post(`/api/v1/production/${c.body.data.id}/approve`).set(bearer(boss));
    return c.body.data.id as string;
  };
  const leftover = (body: Record<string, unknown>, token = cook) =>
    api()
      .post('/api/v1/leftovers')
      .set(bearer(token))
      .send({ date: today, foodItemId: ids.cake, ...body });

  it('AT-11: waste reduces finished stock at cost and shows in the waste summary', async () => {
    await bakeCakes();
    const lo = (await api().get('/api/v1/leftovers/options').set(bearer(cook))).body.data;
    expect(lo.items.map((i: { code: string; inStock: string }) => [i.code, i.inStock])).toEqual([
      ['CAKE', '10'],
    ]);
    expect(lo.preparedItems.map((i: { code: string }) => i.code)).toEqual(['CRUMBS']);
    const w = await leftover({ qty: '3', actionId: ids.waste });
    expect(w.status, JSON.stringify(w.body)).toBe(201);
    expect(w.body.data).toMatchObject({ status: 'saved', cost: '30.00', posted: true });
    expect(await itemStock(ids.cake)).toEqual({ qty: '7', value: '70.00' });
    await leftover({ qty: '2', actionId: ids.meal });
    await leftover({ qty: '1', actionId: ids.keep });
    expect((await itemStock(ids.cake)).qty).toBe('5'); // "keep" moves nothing (FR-LFT-02)
    const summary = (
      await api().get(`/api/v1/leftovers/summary?from=${today}&to=${today}`).set(bearer(boss))
    ).body.data;
    const cost = Object.fromEntries(
      summary.rows.map((r: { effect: string; cost: string }) => [r.effect, r.cost]),
    );
    expect(cost).toMatchObject({ waste: '30.00', staff_meal: '20.00', keep_in_stock: '10.00' });
    const sheet = (
      await api().get(`/api/v1/finished-stock/daily-sheet?date=${today}`).set(bearer(boss))
    ).body.data;
    const row = sheet.find((r: { item: { code: string } }) => r.item.code === 'CAKE');
    expect(row.wasted).toEqual({ qty: '3', value: '30.00' });
    expect(row.staffMeal).toEqual({ qty: '2', value: '20.00' });
    expect((await leftover({ qty: '99', actionId: ids.waste })).body.code).toBe(
      'INSUFFICIENT_STOCK',
    );
  });

  it('FR-LFT-03: converting moves the cost into a prepared item', async () => {
    await bakeCakes();
    const c = await leftover({
      qty: '4',
      actionId: ids.convert,
      convertToItemId: ids.crumbs,
      convertQty: '0.5',
    });
    expect(c.body.data.convertTo.qty).toBe('0.5');
    expect(await itemStock(ids.crumbs)).toEqual({ qty: '0.5', value: '40.00' });
    expect((await leftover({ qty: '1', actionId: ids.convert })).body.code).toBe('CONVERT_TARGET');
  });

  it('FR-LFT-06: above the value limit it waits for the Manager; stock moves on approval', async () => {
    await db().setting.update({ where: { key: 'leftover.approvalValue' }, data: { value: 25 } });
    await bakeCakes();
    const big = await leftover({ qty: '3', actionId: ids.waste });
    expect(big.body.data).toMatchObject({ status: 'submitted', posted: false });
    expect((await itemStock(ids.cake)).qty).toBe('10');
    expect(
      (await api().post(`/api/v1/leftovers/${big.body.data.id}/approve`).set(bearer(cook))).status,
    ).toBe(403);
    const ok = await api().post(`/api/v1/leftovers/${big.body.data.id}/approve`).set(bearer(boss));
    expect(ok.body.data).toMatchObject({ status: 'approved', posted: true });
    expect((await itemStock(ids.cake)).qty).toBe('7');
  });

  it('FR-LFT-05: unused material goes back to its lots and lowers the production cost', async () => {
    const id = await bakeCakes();
    const p = await production(id);
    const line = p.lines[0];
    const tooMuch = await api()
      .post(`/api/v1/production/${id}/returns`)
      .set(bearer(cook))
      .send({ productionLineId: line.id, qty: '3' });
    expect(tooMuch.body.code).toBe('TOO_MUCH');
    const r = await api()
      .post(`/api/v1/production/${id}/returns`)
      .set(bearer(cook))
      .send({ productionLineId: line.id, qty: '0.5' });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.data.lines[0]).toMatchObject({ returnedQty: '0.5', cost: '75.00' });
    expect(r.body.data.costs.materialCost).toBe('75.00');
    expect(r.body.data.unitCost).toBe('7.5');
    expect(await itemStock(ids.cake)).toEqual({ qty: '10', value: '75.00' });
    const lot = await db().stockLot.findFirstOrThrow({ where: { materialId: ids.flour } });
    expect(lot.qtyRemaining.toFixed()).toBe('98.5');
  });
});
