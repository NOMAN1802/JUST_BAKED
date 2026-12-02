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
  | 'g'
  | 'pc'
  | 'kitchen'
  | 'flour'
  | 'sugar'
  | 'oil'
  | 'supplier'
  | 'cake'
  | 'muffin'
  | 'dough'
  | 'sauce'
  | 'pizza'
  | 'gas'
  | 'pack'
  | 'rent';
let ids: Record<Key, string>;

const unitId = async (symbol: string) =>
  (await db().unit.findUniqueOrThrow({ where: { symbol } })).id;

/** Buys materials (store keeper enters, manager approves). */
const buy = async (lines: { materialId: string; qty: string; unitPrice: string }[]) => {
  const created = await api()
    .post('/api/v1/purchases')
    .set(bearer(store))
    .send({
      date: today,
      supplierId: ids.supplier,
      lines: lines.map((l) => ({ ...l, unitId: ids.kg })),
      charges: [],
    });
  expect(created.status).toBe(201);
  const id = created.body.data.id as string;
  expect((await api().post(`/api/v1/purchases/${id}/submit`).set(bearer(store))).status).toBe(200);
  expect((await api().post(`/api/v1/purchases/${id}/approve`).set(bearer(boss))).status).toBe(200);
};

const ingredient = (
  ingredientId: string,
  qty: string,
  unit: string,
  type: 'material' | 'item' = 'material',
): {
  ingredientType: 'material' | 'item';
  ingredientId: string;
  qty: string;
  unitId: string;
  fromOilBatch?: boolean;
} => ({ ingredientType: type, ingredientId, qty, unitId: unit });

const recipe = async (
  foodItemId: string,
  lines: ReturnType<typeof ingredient>[],
  expectedOutput: string,
  extraCosts: { extraCostTypeId: string; value: string }[] = [],
  token = admin,
) =>
  api()
    .post('/api/v1/recipes')
    .set(bearer(token))
    .send({ foodItemId, batchQty: '1', batchUnitId: ids.kg, expectedOutput, lines, extraCosts });

/** Creates and submits a production as the cook. */
const produce = async (
  foodItemId: string,
  batches: string,
  actualOutput: string,
  extra: Record<string, unknown> = {},
  token = cook,
) => {
  const created = await api()
    .post('/api/v1/production')
    .set(bearer(token))
    .send({ date: today, foodItemId, batches, actualOutput, ...extra });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const id = created.body.data.id as string;
  const submitted = await api().post(`/api/v1/production/${id}/submit`).set(bearer(token));
  expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
  return id;
};

const approve = (id: string, token = boss) =>
  api().post(`/api/v1/production/${id}/approve`).set(bearer(token));

const materialQty = async (materialId: string) =>
  (await db().materialStock.findFirst({ where: { materialId } }))?.qty.toFixed() ?? '0';
const itemStock = async (foodItemId: string) => {
  const row = await db().finishedStock.findFirst({ where: { foodItemId } });
  return { qty: row?.qty.toFixed() ?? '0', value: row?.value.toFixed(2) ?? '0.00' };
};

/** NFR-03: for every material and food item, last ledger balance = current stock = lots left. */
const assertBooksBalance = async () => {
  for (const st of await db().materialStock.findMany()) {
    const last = await db().stockLedger.findFirst({
      where: { materialId: st.materialId, storeId: st.storeId },
      orderBy: { id: 'desc' },
    });
    const lots = await db().stockLot.aggregate({
      where: { materialId: st.materialId, storeId: st.storeId },
      _sum: { qtyRemaining: true },
    });
    expect(last?.balanceQty.toFixed()).toBe(st.qty.toFixed());
    expect((lots._sum.qtyRemaining ?? 0).toString()).toBe(st.qty.toFixed());
  }
  for (const st of await db().finishedStock.findMany()) {
    const last = await db().finishedLedger.findFirst({
      where: { foodItemId: st.foodItemId, storeId: st.storeId },
      orderBy: { id: 'desc' },
    });
    const lots = await db().finishedLot.aggregate({
      where: { foodItemId: st.foodItemId, storeId: st.storeId },
      _sum: { qtyRemaining: true },
    });
    expect(last?.balanceQty.toFixed()).toBe(st.qty.toFixed());
    expect((lots._sum.qtyRemaining ?? 0).toString()).toBe(st.qty.toFixed());
  }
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

  const kg = await unitId('kg');
  const g = await unitId('g');
  const pc = await unitId('pc');
  const matCat = await db().materialCategory.findUniqueOrThrow({ where: { name: 'Dry goods' } });
  const oilCat = await db().materialCategory.findUniqueOrThrow({ where: { name: 'Oil' } });
  const mk = (code: string, name: string, categoryId = matCat.id, isReusable = false) =>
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
  const flour = await mk('FLOUR', 'Flour');
  const sugar = await mk('SUGAR', 'Sugar');
  const oil = await mk('OIL', 'Soybean oil', oilCat.id, true);
  const supplier = await db().supplier.create({ data: { name: 'Rahman Traders' } });
  const itemCat = await db().itemCategory.create({ data: { name: 'Baked' } });
  const bakery = await db().section.findUniqueOrThrow({ where: { name: 'Bakery' } });
  const item = (code: string, name: string, unit: string, isPrepared = false) =>
    db().foodItem.create({
      data: { code, name, categoryId: itemCat.id, sectionId: bakery.id, unitId: unit, isPrepared },
    });
  const cake = await item('CAKE', 'Sponge cake', pc);
  const muffin = await item('MUFFIN', 'Muffin', pc);
  const dough = await item('DOUGH', 'Pizza dough', kg, true);
  const sauce = await item('SAUCE', 'Pizza sauce', kg, true);
  const pizza = await item('PIZZA', 'Pizza', pc);
  const gas = await db().extraCostType.create({
    data: { name: 'Gas', chargeMethod: 'fixed_per_batch', defaultValue: '50' },
  });
  const pack = await db().extraCostType.create({
    data: { name: 'Packaging', chargeMethod: 'percent_of_material', defaultValue: '10' },
  });
  const rent = await db().extraCostType.create({
    data: { name: 'Rent', chargeMethod: 'monthly_spread', defaultValue: '30000' },
  });
  ids = {
    kg,
    g,
    pc,
    kitchen: kitchen.id,
    flour: flour.id,
    sugar: sugar.id,
    oil: oil.id,
    supplier: supplier.id,
    cake: cake.id,
    muffin: muffin.id,
    dough: dough.id,
    sauce: sauce.id,
    pizza: pizza.id,
    gas: gas.id,
    pack: pack.id,
    rent: rent.id,
  };
});

describe('recipes (FR-RCP)', () => {
  it('FR-RCP-01/05: saves a recipe and estimates its cost from current FIFO lots', async () => {
    await buy([{ materialId: ids.flour, qty: '10', unitPrice: '60' }]);
    await buy([{ materialId: ids.flour, qty: '10', unitPrice: '70' }]);
    const res = await recipe(ids.cake, [ingredient(ids.flour, '15', ids.kg)], '40');
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const r = res.body.data;
    expect(r.version.versionNo).toBe(1);
    expect(r.version.lines[0].baseQty).toBe('15');
    // 10 × 60 + 5 × 70 = 950 per batch; ÷ 40 = 23.75 per cake.
    expect(r.estimate.totalPerBatch).toBe('950.00');
    expect(r.estimate.perUnit).toBe('23.75');
    expect(r.estimate.lines[0].basis).toBe('fifo');
  });

  it('converts recipe units to the ingredient base unit (BR-01)', async () => {
    const res = await recipe(ids.cake, [ingredient(ids.sugar, '250', ids.g)], '10');
    expect(res.body.data.version.lines[0].baseQty).toBe('0.25');
  });

  it('allows one recipe per item, and only prepared items as ingredients', async () => {
    expect((await recipe(ids.cake, [ingredient(ids.flour, '1', ids.kg)], '1')).status).toBe(201);
    const again = await recipe(ids.cake, [ingredient(ids.flour, '1', ids.kg)], '1');
    expect(again.status).toBe(409);
    const notPrepared = await recipe(ids.pizza, [ingredient(ids.cake, '1', ids.pc, 'item')], '1');
    expect(notPrepared.status).toBe(400);
    expect(notPrepared.body.code).toBe('NOT_PREPARED');
  });

  it('refuses a monthly cost as a recipe default and oil-batch lines on non-reusable materials', async () => {
    const monthly = await recipe(ids.cake, [ingredient(ids.flour, '1', ids.kg)], '1', [
      { extraCostTypeId: ids.rent, value: '1' },
    ]);
    expect(monthly.body.code).toBe('MONTHLY_COST');
    const oilFlour = await recipe(
      ids.cake,
      [{ ...ingredient(ids.flour, '1', ids.kg), fromOilBatch: true }],
      '1',
    );
    expect(oilFlour.body.code).toBe('NOT_REUSABLE');
  });

  it('FR-RCP-06: blocks a circular recipe through prepared items', async () => {
    const d = await recipe(ids.dough, [ingredient(ids.flour, '1', ids.kg)], '1');
    expect(
      (await recipe(ids.sauce, [ingredient(ids.dough, '1', ids.kg, 'item')], '1')).status,
    ).toBe(201);
    const loop = await api()
      .put(`/api/v1/recipes/${d.body.data.id}`)
      .set(bearer(admin))
      .send({
        foodItemId: ids.dough,
        batchQty: '1',
        batchUnitId: ids.kg,
        expectedOutput: '1',
        lines: [ingredient(ids.flour, '1', ids.kg), ingredient(ids.sauce, '1', ids.kg, 'item')],
      });
    expect(loop.status).toBe(400);
    expect(loop.body.code).toBe('RECIPE_CYCLE');
    expect(loop.body.message).toContain('Pizza dough → Pizza sauce → Pizza dough');
  });

  it('FR-RCP-04: editing an unused recipe changes it in place; editing a used one creates a version', async () => {
    await buy([{ materialId: ids.flour, qty: '20', unitPrice: '60' }]);
    const r = (await recipe(ids.cake, [ingredient(ids.flour, '1', ids.kg)], '10')).body.data;
    const body = (qty: string) => ({
      foodItemId: ids.cake,
      batchQty: '1',
      batchUnitId: ids.kg,
      expectedOutput: '10',
      lines: [ingredient(ids.flour, qty, ids.kg)],
    });
    const inPlace = await api().put(`/api/v1/recipes/${r.id}`).set(bearer(admin)).send(body('2'));
    expect(inPlace.body.data.version.versionNo).toBe(1);
    expect(inPlace.body.data.versions).toHaveLength(1);

    const used = await produce(ids.cake, '1', '10');
    const next = await api().put(`/api/v1/recipes/${r.id}`).set(bearer(boss)).send(body('3'));
    expect(next.status).toBe(200);
    expect(next.body.data.version.versionNo).toBe(2);
    expect(next.body.data.versions.filter((v: { isActive: boolean }) => v.isActive)).toHaveLength(
      1,
    );
    // The production keeps the version it used.
    const p = (await api().get(`/api/v1/production/${used}`).set(bearer(cook))).body.data;
    expect(p.recipe.versionNo).toBe(1);
    expect(p.lines[0].plannedQty).toBe('2');
  });

  it('FR-RCP-07: copies a recipe to another item', async () => {
    const r = (await recipe(ids.cake, [ingredient(ids.flour, '2', ids.kg)], '12')).body.data;
    const copy = await api()
      .post(`/api/v1/recipes/${r.id}/copy`)
      .set(bearer(admin))
      .send({ foodItemId: ids.muffin });
    expect(copy.status).toBe(201);
    expect(copy.body.data.foodItem.code).toBe('MUFFIN');
    expect(copy.body.data.version.lines[0].baseQty).toBe('2');
    expect(copy.body.data.version.expectedOutput).toBe('12');
  });

  it('SRS 4.12: kitchen staff can view recipes but not change them', async () => {
    expect(
      (await recipe(ids.cake, [ingredient(ids.flour, '1', ids.kg)], '1', [], cook)).status,
    ).toBe(403);
    expect((await api().get('/api/v1/recipes').set(bearer(cook))).status).toBe(200);
  });
});

describe('production (FR-PRD)', () => {
  it('AT-01 / AT-03 / AT-07: stock moves only on approval; FIFO cost 950; unit cost ÷ 38; yield 95%', async () => {
    await buy([{ materialId: ids.flour, qty: '10', unitPrice: '60' }]);
    await buy([{ materialId: ids.flour, qty: '10', unitPrice: '70' }]);
    await recipe(ids.cake, [ingredient(ids.flour, '15', ids.kg)], '40');

    const id = await produce(ids.cake, '1', '38');
    // AT-03: submitted but not approved → stock unchanged.
    expect(await materialQty(ids.flour)).toBe('20');
    expect((await itemStock(ids.cake)).qty).toBe('0');

    const res = await approve(id);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const p = res.body.data;
    expect(p.status).toBe('approved');
    expect(p.costStatus).toBe('final');
    expect(p.costs.materialCost).toBe('950.00'); // AT-01: 10 × 60 + 5 × 70
    expect(p.costs.totalCost).toBe('950.00');
    expect(p.unitCost).toBe('25'); // AT-07: 950 ÷ 38
    expect(p.plannedOutput).toBe('40');
    expect(p.yieldPct).toBe('95');
    expect(p.lines[0].lots.map((l: { lotNo: string; qty: string }) => [l.lotNo, l.qty])).toEqual([
      ['P-000001', '10'],
      ['P-000002', '5'],
    ]);
    expect(p.outputLot.lotNo).toBe('F-000001');

    // AT-01: 5 kg left, at ৳70.
    const lots = await db().stockLot.findMany({
      where: { materialId: ids.flour, qtyRemaining: { gt: 0 } },
    });
    expect(lots.map((l) => [l.qtyRemaining.toFixed(), l.unitCost.toFixed()])).toEqual([
      ['5', '70'],
    ]);
    // FR-PRD-08: output in finished stock at the unit cost.
    expect(await itemStock(ids.cake)).toEqual({ qty: '38', value: '950.00' });
    await assertBooksBalance();
  });

  it('AT-04: approval is blocked with a shortage list and nothing moves', async () => {
    await buy([
      { materialId: ids.flour, qty: '10', unitPrice: '60' },
      { materialId: ids.sugar, qty: '5', unitPrice: '100' },
    ]);
    await recipe(
      ids.cake,
      [ingredient(ids.sugar, '1', ids.kg), ingredient(ids.flour, '15', ids.kg)],
      '40',
    );
    const id = await produce(ids.cake, '1', '40');
    const res = await approve(id);
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('INSUFFICIENT_STOCK');
    expect(res.body.details.shortages).toEqual([
      expect.objectContaining({
        code: 'FLOUR',
        name: 'Flour',
        unit: 'kg',
        needed: '15',
        available: '10',
      }),
    ]);
    expect(await materialQty(ids.flour)).toBe('10');
    expect(await materialQty(ids.sugar)).toBe('5');
    const after = (await api().get(`/api/v1/production/${id}`).set(bearer(boss))).body.data;
    expect(after.status).toBe('submitted');
  });

  it('FR-PRD-02/03: plans recipe × batches and needs a reason for more than 5% off plan', async () => {
    await buy([{ materialId: ids.flour, qty: '20', unitPrice: '60' }]);
    const r = (await recipe(ids.cake, [ingredient(ids.flour, '2', ids.kg)], '10')).body.data;
    const lineId = r.version.lines[0].id;
    const send = (actualQty: string, varianceReason?: string) =>
      api()
        .post('/api/v1/production')
        .set(bearer(cook))
        .send({
          date: today,
          foodItemId: ids.cake,
          batches: '1.5',
          actualOutput: '15',
          lines: [{ recipeLineId: lineId, actualQty, varianceReason }],
        });
    const noReason = await send('3.2');
    expect(noReason.status).toBe(400);
    expect(noReason.body.errors[0].path).toBe('lines.0.varianceReason');
    expect((await send('3.1')).status).toBe(201); // 3.3% off: no reason needed
    const ok = await send('3.2', 'Dough was dry');
    expect(ok.status).toBe(201);
    expect(ok.body.data.lines[0].plannedQty).toBe('3');
    expect(ok.body.data.plannedOutput).toBe('15');
    expect(ok.body.data.lines[0].variancePct).toBe('6.7');
  });

  it('BR-07 / FR-PRD-06: recipe extra costs default in; fixed × batches and % of material cost', async () => {
    await buy([{ materialId: ids.flour, qty: '10', unitPrice: '60' }]);
    await recipe(ids.cake, [ingredient(ids.flour, '2', ids.kg)], '10', [
      { extraCostTypeId: ids.gas, value: '50' },
      { extraCostTypeId: ids.pack, value: '10' },
    ]);
    const id = await produce(ids.cake, '2', '20');
    const p = (await approve(id)).body.data;
    expect(p.costs.materialCost).toBe('240.00'); // 4 kg × 60
    expect(p.costs.extraCost).toBe('124.00'); // gas 50 × 2 + packaging 10% × 240
    expect(p.costs.totalCost).toBe('364.00');
    expect(p.unitCost).toBe('18.2');
  });

  it('FR-PRD-08 / FR-PRD-10: prepared items come from finished stock; reversal returns every lot', async () => {
    await buy([{ materialId: ids.flour, qty: '10', unitPrice: '60' }]);
    await recipe(ids.dough, [ingredient(ids.flour, '1', ids.kg)], '1');
    await recipe(ids.pizza, [ingredient(ids.dough, '500', ids.g, 'item')], '1');

    const doughRun = await produce(ids.dough, '4', '4');
    expect((await approve(doughRun)).body.data.unitCost).toBe('60');
    const pizzaRun = await produce(ids.pizza, '2', '2');
    const pizza = (await approve(pizzaRun)).body.data;
    expect(pizza.costs.preparedItemCost).toBe('60.00'); // 1 kg dough at 60
    expect(pizza.unitCost).toBe('30');
    expect((await itemStock(ids.dough)).qty).toBe('3');
    await assertBooksBalance();

    // The dough output has been used, so that production cannot be reversed yet.
    const blocked = await api()
      .post(`/api/v1/production/${doughRun}/reverse`)
      .set(bearer(admin))
      .send({ reason: 'Wrong batch count' });
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('OUTPUT_USED');

    // Only the Admin reverses (SRS 4.12).
    const notAdmin = await api()
      .post(`/api/v1/production/${pizzaRun}/reverse`)
      .set(bearer(boss))
      .send({ reason: 'x x x' });
    expect(notAdmin.status).toBe(403);

    const undoPizza = await api()
      .post(`/api/v1/production/${pizzaRun}/reverse`)
      .set(bearer(admin))
      .send({ reason: 'Entered twice' });
    expect(undoPizza.status, JSON.stringify(undoPizza.body)).toBe(200);
    expect(undoPizza.body.data.status).toBe('reversed');
    expect(await itemStock(ids.pizza)).toEqual({ qty: '0', value: '0.00' });
    expect((await itemStock(ids.dough)).qty).toBe('4');

    const undoDough = await api()
      .post(`/api/v1/production/${doughRun}/reverse`)
      .set(bearer(admin))
      .send({ reason: 'Wrong batch count' });
    expect(undoDough.status).toBe(200);
    const lot = await db().stockLot.findFirstOrThrow({ where: { materialId: ids.flour } });
    expect([lot.lotNo, lot.qtyRemaining.toFixed()]).toEqual(['P-000001', '10']);
    expect(await materialQty(ids.flour)).toBe('10');
    await assertBooksBalance();
  });

  it('oil-batch lines take no stock themselves; cost stays provisional until the batch closes (FR-CST-02)', async () => {
    await buy([
      { materialId: ids.flour, qty: '10', unitPrice: '60' },
      { materialId: ids.oil, qty: '5', unitPrice: '200' },
    ]);
    await recipe(
      ids.cake,
      [
        ingredient(ids.flour, '1', ids.kg),
        { ...ingredient(ids.oil, '0.2', ids.kg), fromOilBatch: true },
      ],
      '10',
    );
    const batch = await api()
      .post('/api/v1/oil-batches')
      .set(bearer(cook))
      .send({ date: today, materialId: ids.oil, qty: '3' });
    await api().post(`/api/v1/oil-batches/${batch.body.data.id}/submit`).set(bearer(cook));
    await api().post(`/api/v1/oil-batches/${batch.body.data.id}/approve`).set(bearer(boss));
    expect(await materialQty(ids.oil)).toBe('2'); // the batch took 3 kg, not the production
    const p = (
      await approve(await produce(ids.cake, '1', '10', { oilBatchId: batch.body.data.id }))
    ).body.data;
    expect(p.costStatus).toBe('provisional');
    expect(p.costs.oilCost).toBe('0.00');
    expect(await materialQty(ids.oil)).toBe('2');
  });

  it('SRS 6: needs actual output to submit, the creator cannot approve, and rejection returns it', async () => {
    await recipe(ids.cake, [ingredient(ids.flour, '1', ids.kg)], '10');
    const draft = await api()
      .post('/api/v1/production')
      .set(bearer(cook))
      .send({ date: today, foodItemId: ids.cake, batches: '1', actualOutput: '' });
    expect(draft.status).toBe(201);
    const noOutput = await api()
      .post(`/api/v1/production/${draft.body.data.id}/submit`)
      .set(bearer(cook));
    expect(noOutput.body.code).toBe('NO_OUTPUT');

    const id = await produce(ids.cake, '1', '10', {}, cook);
    expect((await approve(id, cook)).status).toBe(403); // kitchen staff cannot approve
    const rejected = await api()
      .post(`/api/v1/production/${id}/reject`)
      .set(bearer(boss))
      .send({ reason: 'Wrong item' });
    expect(rejected.body.data.status).toBe('rejected');
    const note = await db().notification.findFirst({
      where: { entityId: id, type: 'approval_result' },
    });
    expect(note?.title).toContain('rejected');
  });

  it('FR-USR-04: kitchen staff see only their own kitchen; approvals inbox lists productions', async () => {
    const other = await db().kitchen.create({
      data: {
        code: 'K2',
        name: 'Second kitchen',
        branchId: (await db().branch.findFirstOrThrow()).id,
      },
    });
    await createUser('cook2', SYSTEM_ROLES.kitchenStaff, { kitchenId: other.id });
    const cook2 = (await loginAs('cook2')).token;
    await recipe(ids.cake, [ingredient(ids.flour, '1', ids.kg)], '10');
    const id = await produce(ids.cake, '1', '10');

    expect((await api().get(`/api/v1/production/${id}`).set(bearer(cook2))).status).toBe(404);
    expect((await api().get('/api/v1/production').set(bearer(cook2))).body.data).toHaveLength(0);
    const mine = (await api().get('/api/v1/production').set(bearer(cook))).body.data;
    expect(mine.map((p: { id: string; kitchen: { id: string } }) => [p.id, p.kitchen.id])).toEqual([
      [id, ids.kitchen],
    ]);

    const options = await api().get('/api/v1/production/options').set(bearer(cook));
    expect(options.status).toBe(200);
    expect(options.body.data.items.map((i: { code: string }) => i.code)).toEqual(['CAKE']);
    expect(options.body.data.extraCostTypes.map((t: { name: string }) => t.name)).toEqual([
      'Gas',
      'Packaging',
    ]);

    const inbox = (await api().get('/api/v1/approvals').set(bearer(boss))).body.data;
    expect(inbox).toEqual([
      expect.objectContaining({ kind: 'production', id, link: `/production/${id}` }),
    ]);
  });
});

describe('finished stock (FR-FGS)', () => {
  it('FR-FGS-01/03/04: live stock, lots, low-stock alert and the daily sheet', async () => {
    await db().foodItem.update({ where: { id: ids.cake }, data: { lowStockLimit: '50' } });
    await buy([{ materialId: ids.flour, qty: '10', unitPrice: '60' }]);
    await recipe(ids.cake, [ingredient(ids.flour, '2', ids.kg)], '10');
    await approve(await produce(ids.cake, '1', '10'));

    const live = await api().get('/api/v1/finished-stock').set(bearer(cook));
    expect(live.status).toBe(200);
    const cake = live.body.data.find((r: { item: { code: string } }) => r.item.code === 'CAKE');
    expect(cake).toMatchObject({
      qty: '10',
      value: '120.00',
      avgCost: '12',
      openLots: 1,
      alert: 'low',
    });

    const lots = await api().get(`/api/v1/finished-stock/items/${ids.cake}/lots`).set(bearer(cook));
    expect(lots.body.data[0]).toMatchObject({
      lotNo: 'F-000001',
      qtyRemaining: '10',
      unitCost: '12',
    });

    const sheet = await api()
      .get(`/api/v1/finished-stock/daily-sheet?date=${today}`)
      .set(bearer(boss));
    const row = sheet.body.data.find((r: { item: { code: string } }) => r.item.code === 'CAKE');
    expect(row.produced).toEqual({ qty: '10', value: '120.00' });
    expect(row.closing).toEqual({ qty: '10', value: '120.00' });

    const alerts = (await api().get('/api/v1/stock/alerts').set(bearer(boss))).body.data;
    expect(alerts).toEqual(
      expect.arrayContaining([expect.objectContaining({ objectType: 'food_item', type: 'low' })]),
    );
    // Store keepers have no finished-stock permission (SRS 4.12).
    expect((await api().get('/api/v1/finished-stock').set(bearer(store))).status).toBe(403);
  });
});
