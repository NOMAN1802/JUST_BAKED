import { Api, db, type Reference } from './fixtures';

/** Today in Asia/Dhaka as YYYY-MM-DD (the API's business date). */
export const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
/** DD/MM/YYYY, as the UI and sales files write dates. */
export const dmy = (iso: string) => iso.split('-').reverse().join('/');

/**
 * Master data the acceptance tests share, written straight to the database (setup screens have
 * their own tests). Documents are made through the API, so they pass the real business rules.
 */
export const setupWorld = async (ref: Reference) => {
  const unit = async (symbol: string) =>
    (await db().unit.findUniqueOrThrow({ where: { symbol } })).id;
  const kg = await unit('kg');
  const pc = await unit('pc');
  const dry = await db().materialCategory.findUniqueOrThrow({ where: { name: 'Dry goods' } });
  const oilCat = await db().materialCategory.findUniqueOrThrow({ where: { name: 'Oil' } });
  const material = (
    code: string,
    name: string,
    opts: { categoryId?: string; isReusable?: boolean; lowStockLimit?: string } = {},
  ) =>
    db().material.create({
      data: {
        code,
        name,
        categoryId: opts.categoryId ?? dry.id,
        baseUnitId: kg,
        isReusable: opts.isReusable ?? false,
        lowStockLimit: opts.lowStockLimit ?? '0',
        purchaseUnits: { create: [{ unitId: kg }] },
      },
    });
  const flour = await material('FLOUR', 'Flour', { lowStockLimit: '25' });
  const sugar = await material('SUGAR', 'Sugar');
  const oil = await material('OIL', 'Frying oil', { categoryId: oilCat.id, isReusable: true });
  const supplier = await db().supplier.create({ data: { name: 'Rahman Traders' } });

  const cat = await db().itemCategory.create({ data: { name: 'Kitchen' } });
  const bakery = await db().section.findUniqueOrThrow({ where: { name: 'Bakery' } });
  const restaurant = await db().section.findUniqueOrThrow({ where: { name: 'Restaurant' } });
  const food = (code: string, name: string, unitId: string, sectionId: string) =>
    db().foodItem.create({ data: { code, name, categoryId: cat.id, sectionId, unitId } });
  const cake = await food('CAKE', 'Sponge cake', pc, bakery.id);
  const burger = await food('CB-01', 'Chicken Burger', pc, restaurant.id);
  const fast = await food('FAST', 'Fast food', kg, restaurant.id);
  const lunch = await food('LUNCH', 'Lunch', kg, restaurant.id);

  const api = {
    admin: await Api.as('admin'),
    store: await Api.as('store'),
    boss: await Api.as('boss'),
    cook: await Api.as('cook'),
  };
  return {
    ref,
    api,
    ids: {
      kg,
      pc,
      flour: flour.id,
      sugar: sugar.id,
      oil: oil.id,
      supplier: supplier.id,
      cake: cake.id,
      burger: burger.id,
      fast: fast.id,
      lunch: lunch.id,
    },
  };
};
export type World = Awaited<ReturnType<typeof setupWorld>>;

/** A purchase entered by the store keeper and approved by the Manager. */
export const buy = async (
  w: World,
  lines: { materialId: string; qty: string; unitPrice: string }[],
) => {
  const p = await w.api.store.post<{ id: string }>('/purchases', {
    date: today(),
    supplierId: w.ids.supplier,
    lines: lines.map((l) => ({ ...l, unitId: w.ids.kg })),
    charges: [],
  });
  await w.api.store.post(`/purchases/${p.id}/submit`);
  await w.api.boss.post(`/purchases/${p.id}/approve`);
  return p.id;
};

type RecipeLine = { materialId: string; qty: string; fromOilBatch?: boolean };
/** An active recipe for one batch (made by the Admin). */
export const recipe = (w: World, foodItemId: string, lines: RecipeLine[], expectedOutput: string) =>
  w.api.admin.post('/recipes', {
    foodItemId,
    batchQty: '1',
    batchUnitId: w.ids.kg,
    expectedOutput,
    lines: lines.map((l) => ({
      ingredientType: 'material',
      ingredientId: l.materialId,
      qty: l.qty,
      unitId: w.ids.kg,
      ...(l.fromOilBatch ? { fromOilBatch: true } : {}),
    })),
  });

/** A production entered and sent by the cook; approved by the Manager unless `approve` is false. */
export const produce = async (
  w: World,
  foodItemId: string,
  opts: { batches?: string; actualOutput: string; oilBatchId?: string; approve?: boolean },
) => {
  const p = await w.api.cook.post<{ id: string; number: string }>('/production', {
    date: today(),
    foodItemId,
    batches: opts.batches ?? '1',
    actualOutput: opts.actualOutput,
    oilBatchId: opts.oilBatchId ?? null,
  });
  await w.api.cook.post(`/production/${p.id}/submit`);
  if (opts.approve !== false) await w.api.boss.post(`/production/${p.id}/approve`);
  return p;
};

/** An oil batch opened by the cook and approved by the Manager (FR-OIL-01). */
export const openOilBatch = async (w: World, qty: string) => {
  const b = await w.api.cook.post<{ id: string; number: string }>('/oil-batches', {
    date: today(),
    materialId: w.ids.oil,
    qty,
  });
  await w.api.cook.post(`/oil-batches/${b.id}/submit`);
  await w.api.boss.post(`/oil-batches/${b.id}/approve`);
  return b;
};
