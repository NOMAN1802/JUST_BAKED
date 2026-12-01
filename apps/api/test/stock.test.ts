import { beforeEach, describe, expect, it } from 'vitest';
import { SYSTEM_ROLES } from '@jb/contracts';
import { daysAgo, todayDhaka } from '../src/lib/dates';
import { db } from '../src/lib/prisma';
import { api, bearer, createUser, loginAs, resetDb } from './helpers';

let admin: string;
let store: string;
let boss: string;
let ids: { kg: string; g: string; flour: string; sugar: string; supplier: string; spoiled: string };

const today = todayDhaka();
const dateDaysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

const line = (materialId: string, qty: string, unitPrice: string, unitId = ids.kg) => ({
  materialId,
  unitId,
  qty,
  unitPrice,
});

/** Creates, submits (as the store keeper) and approves (as the manager) a purchase. */
const buy = async (
  lines: ReturnType<typeof line>[],
  opts: { charges?: unknown[]; date?: string } = {},
) => {
  const created = await api()
    .post('/api/v1/purchases')
    .set(bearer(store))
    .send({
      date: opts.date ?? today,
      supplierId: ids.supplier,
      lines,
      charges: opts.charges ?? [],
    });
  expect(created.status).toBe(201);
  const id = created.body.data.id as string;
  expect((await api().post(`/api/v1/purchases/${id}/submit`).set(bearer(store))).status).toBe(200);
  const approved = await api().post(`/api/v1/purchases/${id}/approve`).set(bearer(boss));
  expect(approved.status).toBe(200);
  return approved.body.data;
};

const adjustment = async (type: 'damage' | 'count', materialId: string, qty: string) => {
  const created = await api()
    .post('/api/v1/adjustments')
    .set(bearer(store))
    .send({
      type,
      date: today,
      reasonId: type === 'damage' ? ids.spoiled : null,
      lines: [{ materialId, qty }],
    });
  expect(created.status).toBe(201);
  const id = created.body.data.id as string;
  expect((await api().post(`/api/v1/adjustments/${id}/submit`).set(bearer(store))).status).toBe(
    200,
  );
  return id;
};

const approveAdj = (id: string, token = boss) =>
  api().post(`/api/v1/adjustments/${id}/approve`).set(bearer(token));

const stockOf = async (materialId: string) => {
  const row = await db().materialStock.findFirst({ where: { materialId } });
  return { qty: row?.qty.toFixed() ?? '0', value: row?.value.toFixed(2) ?? '0.00' };
};

/** NFR-03: ledger balance = current stock = sum of lots left, for every material. */
const assertBooksBalance = async () => {
  for (const s of await db().materialStock.findMany()) {
    const last = await db().stockLedger.findFirst({
      where: { materialId: s.materialId, storeId: s.storeId },
      orderBy: { id: 'desc' },
    });
    const lots = await db().stockLot.aggregate({
      where: { materialId: s.materialId, storeId: s.storeId },
      _sum: { qtyRemaining: true },
    });
    expect(last?.balanceQty.toFixed()).toBe(s.qty.toFixed());
    expect((lots._sum.qtyRemaining ?? 0).toString()).toBe(s.qty.toFixed());
  }
};

beforeEach(async () => {
  await resetDb();
  await createUser('admin');
  await createUser('store', SYSTEM_ROLES.storeKeeper);
  await createUser('boss', SYSTEM_ROLES.manager);
  admin = (await loginAs('admin')).token;
  store = (await loginAs('store')).token;
  boss = (await loginAs('boss')).token;

  const unit = async (symbol: string) =>
    (await db().unit.findUniqueOrThrow({ where: { symbol } })).id;
  const kg = await unit('kg');
  const g = await unit('g');
  const cat = await db().materialCategory.findUniqueOrThrow({ where: { name: 'Dry goods' } });
  const mk = (code: string, name: string, limit: string, price = '0') =>
    db().material.create({
      data: {
        code,
        name,
        categoryId: cat.id,
        baseUnitId: kg,
        lowStockLimit: limit,
        standardPrice: price,
        purchaseUnits: { create: [{ unitId: kg }, { unitId: g }] },
      },
    });
  const flour = await mk('FLOUR', 'Flour', '25', '60');
  const sugar = await mk('SUGAR', 'Sugar', '0');
  const supplier = await db().supplier.create({ data: { name: 'Rahman Traders' } });
  const spoiled = await db().adjustmentReason.findUniqueOrThrow({ where: { name: 'Spoiled' } });
  ids = { kg, g, flour: flour.id, sugar: sugar.id, supplier: supplier.id, spoiled: spoiled.id };
});

describe('purchases (FR-PUR)', () => {
  it('AT-02: ৳100 transport over lines worth ৳600 and ৳400 is split ৳60 and ৳40', async () => {
    const p = await buy([line(ids.flour, '10', '60'), line(ids.sugar, '8', '50')], {
      charges: [{ kind: 'transport', amount: '100' }],
    });
    expect(p.lines.map((l: { chargeShare: string }) => l.chargeShare)).toEqual(['60', '40']);
    expect(p.lines.map((l: { landedUnitCost: string }) => l.landedUnitCost)).toEqual(['66', '55']);
    expect(p).toMatchObject({
      subtotal: '1000',
      chargesTotal: '100',
      total: '1100',
      status: 'approved',
    });
    const lot = await db().stockLot.findFirstOrThrow({ where: { materialId: ids.flour } });
    expect(lot.unitCost.toFixed()).toBe('66');
    expect(lot.lotNo).toMatch(/^P-\d{6}$/);
  });

  it('AT-03: a submitted purchase does not change stock until the Manager approves it', async () => {
    const created = await api()
      .post('/api/v1/purchases')
      .set(bearer(store))
      .send({ date: today, supplierId: ids.supplier, lines: [line(ids.flour, '10', '60')] });
    const id = created.body.data.id;
    expect(created.body.data.number).toMatch(/^PUR-\d{6}$/);
    await api().post(`/api/v1/purchases/${id}/submit`).set(bearer(store));
    expect((await stockOf(ids.flour)).qty).toBe('0');
    expect(await db().stockLot.count()).toBe(0);

    await api().post(`/api/v1/purchases/${id}/approve`).set(bearer(boss));
    expect(await stockOf(ids.flour)).toEqual({ qty: '10', value: '600.00' });
    await assertBooksBalance();
  });

  it('converts purchase units to the base unit (BR-01)', async () => {
    const p = await buy([line(ids.flour, '500', '0.06', ids.g)]);
    expect(p.lines[0]).toMatchObject({ baseQty: '0.5', basePrice: '60', lineValue: '30' });
    expect((await stockOf(ids.flour)).qty).toBe('0.5');
  });

  it('flags prices that differ from the last price by more than 10% (FR-PUR-07)', async () => {
    const res = await api()
      .post('/api/v1/purchases')
      .set(bearer(store))
      .send({
        date: today,
        supplierId: ids.supplier,
        lines: [line(ids.flour, '10', '70'), line(ids.flour, '1', '65')],
      });
    expect(res.body.data.lines.map((l: { priceFlag: boolean }) => l.priceFlag)).toEqual([
      true,
      false,
    ]);
    expect(res.body.data.lines[0].lastBasePrice).toBe('60');
  });

  it('only the creator edits a draft; submitted is read-only; rejection returns it for fixing', async () => {
    const created = await api()
      .post('/api/v1/purchases')
      .set(bearer(store))
      .send({ date: today, supplierId: ids.supplier, lines: [line(ids.flour, '10', '60')] });
    const id = created.body.data.id;
    const body = { date: today, supplierId: ids.supplier, lines: [line(ids.flour, '12', '60')] };
    expect((await api().put(`/api/v1/purchases/${id}`).set(bearer(admin)).send(body)).status).toBe(
      200,
    );

    await api().post(`/api/v1/purchases/${id}/submit`).set(bearer(store));
    expect((await api().put(`/api/v1/purchases/${id}`).set(bearer(store)).send(body)).status).toBe(
      409,
    );

    const noReason = await api()
      .post(`/api/v1/purchases/${id}/reject`)
      .set(bearer(boss))
      .send({ reason: '' });
    expect(noReason.status).toBe(400);
    const rejected = await api()
      .post(`/api/v1/purchases/${id}/reject`)
      .set(bearer(boss))
      .send({ reason: 'Wrong invoice' });
    expect(rejected.body.data).toMatchObject({
      status: 'rejected',
      rejectionReason: 'Wrong invoice',
    });
    const note = await db().notification.findFirstOrThrow({ where: { type: 'approval_result' } });
    expect(note.title).toMatch(/rejected/);

    const fixed = await api().put(`/api/v1/purchases/${id}`).set(bearer(store)).send(body);
    expect(fixed.body.data.status).toBe('draft');
  });

  it('approver and creator must differ, except for the Admin', async () => {
    const role = await api()
      .post('/api/v1/roles')
      .set(bearer(admin))
      .send({
        name: 'Buyer-approver',
        permissions: ['purchases:view', 'purchases:create', 'purchases:approve'],
      });
    await api()
      .post('/api/v1/users')
      .set(bearer(admin))
      .send({ name: 'BA', username: 'buyer', roleId: role.body.data.id, password: 'Buyer-pass-1' })
      .expect(201);
    const ba = (await loginAs('buyer', 'Buyer-pass-1')).token;
    const created = await api()
      .post('/api/v1/purchases')
      .set(bearer(ba))
      .send({ date: today, supplierId: ids.supplier, lines: [line(ids.flour, '1', '60')] });
    await api().post(`/api/v1/purchases/${created.body.data.id}/submit`).set(bearer(ba));
    const own = await api()
      .post(`/api/v1/purchases/${created.body.data.id}/approve`)
      .set(bearer(ba));
    expect(own.status).toBe(403);
    expect(own.body.code).toBe('OWN_RECORD');

    const mine = await api()
      .post('/api/v1/purchases')
      .set(bearer(admin))
      .send({ date: today, supplierId: ids.supplier, lines: [line(ids.flour, '1', '60')] });
    await api().post(`/api/v1/purchases/${mine.body.data.id}/submit`).set(bearer(admin));
    expect(
      (await api().post(`/api/v1/purchases/${mine.body.data.id}/approve`).set(bearer(admin)))
        .status,
    ).toBe(200);
  });

  it('back-dating is limited to 3 days for staff (BR-15) and future dates are refused', async () => {
    const send = (token: string, date: string) =>
      api()
        .post('/api/v1/purchases')
        .set(bearer(token))
        .send({ date, supplierId: ids.supplier, lines: [line(ids.flour, '1', '60')] });
    expect(daysAgo(dateDaysAgo(5))).toBeGreaterThan(3);
    const old = await send(store, dateDaysAgo(5));
    expect(old.status).toBe(400);
    expect(old.body.code).toBe('BACKDATE_LIMIT');
    expect((await send(store, dateDaysAgo(-2))).body.code).toBe('FUTURE_DATE');
    expect((await send(admin, dateDaysAgo(5))).status).toBe(201);
  });

  it('only approved, unused purchases can be reversed, and only by the Admin (FR-PUR-05)', async () => {
    const p = await buy([line(ids.flour, '10', '60')]);
    const byManager = await api()
      .post(`/api/v1/purchases/${p.id}/reverse`)
      .set(bearer(boss))
      .send({ reason: 'Duplicate' });
    expect(byManager.status).toBe(403);
    const rev = await api()
      .post(`/api/v1/purchases/${p.id}/reverse`)
      .set(bearer(admin))
      .send({ reason: 'Duplicate entry' });
    expect(rev.body.data.status).toBe('reversed');
    expect(await stockOf(ids.flour)).toEqual({ qty: '0', value: '0.00' });

    const p2 = await buy([line(ids.flour, '10', '60')]);
    await approveAdj(await adjustment('damage', ids.flour, '1'));
    const used = await api()
      .post(`/api/v1/purchases/${p2.id}/reverse`)
      .set(bearer(admin))
      .send({ reason: 'Duplicate' });
    expect(used.status).toBe(409);
    expect(used.body.code).toBe('LOT_USED');
    await assertBooksBalance();
  });

  it('keeps price history with last, lowest, highest and weighted average (FR-PUR-06)', async () => {
    await buy([line(ids.flour, '10', '60')]);
    await buy([line(ids.flour, '30', '70')]);
    const res = await api()
      .get(`/api/v1/purchases/price-history?materialId=${ids.flour}`)
      .set(bearer(store));
    expect(res.body.data.points).toHaveLength(2);
    expect(res.body.data.stats).toEqual({
      last: '70',
      lowest: '60',
      highest: '70',
      average: '67.5',
    });
  });
});

describe('stock (FR-STK)', () => {
  it('AT-01: 10 kg at ৳60 then 10 kg at ৳70; using 15 kg costs ৳950 and leaves 5 kg at ৳70', async () => {
    await buy([line(ids.flour, '10', '60')]);
    await buy([line(ids.flour, '10', '70')]);
    const res = await approveAdj(await adjustment('damage', ids.flour, '15'));
    expect(res.status).toBe(200);
    expect(res.body.data.lines[0]).toMatchObject({ postedQty: '-15', postedValue: '-950' });
    expect(await stockOf(ids.flour)).toEqual({ qty: '5', value: '350.00' });
    const lots = await api().get(`/api/v1/stock/materials/${ids.flour}/lots`).set(bearer(store));
    expect(lots.body.data).toHaveLength(1);
    expect(lots.body.data[0]).toMatchObject({ qtyRemaining: '5', unitCost: '70' });
    await assertBooksBalance();
  });

  it('FR-STK-07: approval is blocked when stock is short, and nothing changes', async () => {
    await buy([line(ids.flour, '10', '60')]);
    const id = await adjustment('damage', ids.flour, '11');
    const res = await approveAdj(id);
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({
      code: 'INSUFFICIENT_STOCK',
      details: { available: '10', requested: '11' },
    });
    expect(res.body.message).toMatch(/10 kg available, 11 kg needed/);
    expect((await db().adjustment.findUniqueOrThrow({ where: { id } })).status).toBe('submitted');
    expect((await stockOf(ids.flour)).qty).toBe('10');
  });

  it('NFR-04: two approvals racing for the same stock never overdraw it', async () => {
    await buy([line(ids.flour, '10', '60')]);
    await createUser('boss2', SYSTEM_ROLES.manager);
    const boss2 = (await loginAs('boss2')).token;
    const a = await adjustment('damage', ids.flour, '7');
    const b = await adjustment('damage', ids.flour, '7');
    const results = await Promise.all([approveAdj(a, boss), approveAdj(b, boss2)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 422]);
    expect((await stockOf(ids.flour)).qty).toBe('3');
    await assertBooksBalance();
  });

  it('AT-08: one alert at the limit, not repeated, resolved when a purchase lifts stock', async () => {
    await buy([line(ids.flour, '40', '60')]);
    expect(await db().stockAlert.count()).toBe(0);

    await approveAdj(await adjustment('damage', ids.flour, '15')); // 25 = the limit
    const alerts = await api().get('/api/v1/stock/alerts').set(bearer(store));
    expect(alerts.body.data).toHaveLength(1);
    expect(alerts.body.data[0]).toMatchObject({ type: 'low', qty: '25', limit: '25' });
    // Admin, manager and store keeper are told once.
    expect(await db().notification.count({ where: { type: 'low_stock' } })).toBe(3);

    await approveAdj(await adjustment('damage', ids.flour, '5'));
    expect(await db().stockAlert.count({ where: { status: 'active' } })).toBe(1);
    expect(await db().notification.count({ where: { type: 'low_stock' } })).toBe(3);

    await approveAdj(await adjustment('damage', ids.flour, '20')); // zero → out of stock
    expect((await api().get('/api/v1/stock/alerts').set(bearer(store))).body.data[0].type).toBe(
      'out',
    );
    expect(await db().notification.count({ where: { type: 'out_of_stock' } })).toBe(3);

    await buy([line(ids.flour, '50', '60')]);
    expect(await db().stockAlert.count({ where: { status: 'active' } })).toBe(0);
    const live = await api().get('/api/v1/stock/live').set(bearer(store));
    const flour = live.body.data.find(
      (r: { material: { code: string } }) => r.material.code === 'FLOUR',
    );
    expect(flour.alert).toBeNull();
  });

  it('a stock count posts the difference: shortages leave FIFO, extra stock enters at the newest cost', async () => {
    await buy([line(ids.flour, '10', '60')]);
    const short = await approveAdj(await adjustment('count', ids.flour, '8'));
    expect(short.body.data.lines[0]).toMatchObject({
      systemQty: '10',
      postedQty: '-2',
      postedValue: '-120',
    });
    const extra = await approveAdj(await adjustment('count', ids.flour, '9'));
    expect(extra.body.data.lines[0]).toMatchObject({ postedQty: '1', postedValue: '60' });
    expect((await stockOf(ids.flour)).qty).toBe('9');
    await assertBooksBalance();
  });

  it('damage needs a reason of the right kind', async () => {
    const count = await db().adjustmentReason.findUniqueOrThrow({
      where: { name: 'Physical count difference' },
    });
    const bad = await api()
      .post('/api/v1/adjustments')
      .set(bearer(store))
      .send({
        type: 'damage',
        date: today,
        reasonId: count.id,
        lines: [{ materialId: ids.flour, qty: '1' }],
      });
    expect(bad.status).toBe(400);
    const none = await api()
      .post('/api/v1/adjustments')
      .set(bearer(store))
      .send({ type: 'damage', date: today, lines: [{ materialId: ids.flour, qty: '1' }] });
    expect(none.body.errors[0].path).toBe('reasonId');
  });

  it('opening stock: entered once, corrected by the Admin, locked against changes (FR-STK-01)', async () => {
    const put = (token: string, body: object) =>
      api().put(`/api/v1/stock/opening/${ids.flour}`).set(bearer(token)).send(body);
    expect((await put(store, { qty: '12', unitCost: '58' })).status).toBe(200);
    const lot = await db().stockLot.findFirstOrThrow({ where: { source: 'opening' } });
    expect(lot.lotNo).toMatch(/^O-/);
    expect((await put(store, { qty: '13', unitCost: '58' })).body.code).toBe('ALREADY_ENTERED');

    expect((await put(admin, { qty: '13', unitCost: '59' })).status).toBe(200);
    expect(await stockOf(ids.flour)).toEqual({ qty: '13', value: '767.00' });

    expect((await api().post('/api/v1/stock/opening/lock').set(bearer(admin))).status).toBe(200);
    const locked = await api()
      .put(`/api/v1/stock/opening/${ids.sugar}`)
      .set(bearer(store))
      .send({ qty: '1', unitCost: '1' });
    expect(locked.body.code).toBe('OPENING_LOCKED');
    expect((await put(admin, { qty: '14', unitCost: '59' })).body.code).toBe('REASON_REQUIRED');
    expect(
      (await put(admin, { qty: '14', unitCost: '59', reason: 'Recounted shelf' })).status,
    ).toBe(200);
    await assertBooksBalance();
  });

  it('the daily stock sheet adds up from opening to closing (FR-STK-06)', async () => {
    await buy([line(ids.flour, '10', '60')], { date: dateDaysAgo(1) });
    await buy([line(ids.flour, '10', '70')]);
    await approveAdj(await adjustment('damage', ids.flour, '15'));
    await approveAdj(await adjustment('count', ids.flour, '4'));
    const res = await api().get(`/api/v1/stock/daily-sheet?date=${today}`).set(bearer(store));
    const row = res.body.data.find(
      (r: { material: { code: string } }) => r.material.code === 'FLOUR',
    );
    expect(row).toMatchObject({
      opening: { qty: '10', value: '600.00' },
      purchased: { qty: '10', value: '700.00' },
      damaged: { qty: '15', value: '950.00' },
      adjusted: { qty: '-1', value: '-70.00' },
      closing: { qty: '4', value: '280.00' },
    });
  });
});

describe('approvals inbox and notifications', () => {
  it('lists what each user can approve and tells approvers when something is submitted', async () => {
    const created = await api()
      .post('/api/v1/purchases')
      .set(bearer(store))
      .send({ date: today, supplierId: ids.supplier, lines: [line(ids.flour, '10', '75')] });
    await api().post(`/api/v1/purchases/${created.body.data.id}/submit`).set(bearer(store));
    await adjustment('damage', ids.sugar, '1');

    const inbox = await api().get('/api/v1/approvals').set(bearer(boss));
    expect(inbox.body.data.map((i: { kind: string }) => i.kind)).toEqual(['purchase', 'damage']);
    expect(inbox.body.data[0]).toMatchObject({ flags: 1, amount: '750.00' });
    expect((await api().get('/api/v1/approvals').set(bearer(store))).body.data).toEqual([]);

    const bell = await api().get('/api/v1/notifications').set(bearer(boss));
    expect(bell.body.unread).toBe(2);
    expect(bell.body.data[1].title).toMatch(/needs approval/);
    await api().post('/api/v1/notifications/read-all').set(bearer(boss));
    expect((await api().get('/api/v1/notifications').set(bearer(boss))).body.unread).toBe(0);
  });

  it('the Admin decides which roles get which notifications (FR-NTF-02)', async () => {
    const rules = (await api().get('/api/v1/notifications/rules').set(bearer(admin))).body.data;
    const storeRole = await db().role.findUniqueOrThrow({
      where: { code: SYSTEM_ROLES.storeKeeper },
    });
    expect(rules.low_stock).toContain(storeRole.id);
    const res = await api()
      .put('/api/v1/notifications/rules')
      .set(bearer(admin))
      .send({ low_stock: rules.low_stock.filter((r: string) => r !== storeRole.id) });
    expect(res.status).toBe(200);

    await buy([line(ids.flour, '30', '60')]);
    await approveAdj(await adjustment('damage', ids.flour, '10'));
    expect(await db().notification.count({ where: { type: 'low_stock' } })).toBe(2);
  });
});
