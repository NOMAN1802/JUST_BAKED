/**
 * NFR-01/02 load data: 12 months of approved purchases, productions, sales and leftovers over
 * 1,000 materials and 1,000 food items, written straight to the tables in bulk.
 *
 * This is test data for timing only. It skips the stock services on purpose (going through them
 * would take hours) but keeps the shape the screens read: lots, lot uses, ledgers with running
 * balances, current stock, sales with COGS, audit rows and document counters.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { SYSTEM_ROLES } from '@jb/contracts';
import { seedReferenceData, type PrismaClient } from '@jb/db';
import { D, dec, roundMoney, roundQty, type Dec } from '@jb/domain';
import { isoDate, todayDhaka, toDate } from '../src/lib/dates';

export interface LoadScale {
  days: number;
  materials: number;
  foodItems: number;
  /** Items that are produced and sold every day; the rest only exist as master data. */
  activeItems: number;
  purchasesPerDay: number;
  linesPerPurchase: number;
  productionsPerDay: number;
  salesLinesPerDay: number;
  leftoversPerDay: number;
}

/** SRS NFR-01/02: 12 months, 1,000 materials and 1,000 food items. */
export const DEFAULT_SCALE: LoadScale = {
  days: 365,
  materials: 1000,
  foodItems: 1000,
  activeItems: 300,
  purchasesPerDay: 10,
  linesPerPurchase: 8,
  productionsPerDay: 40,
  salesLinesPerDay: 1000,
  leftoversPerDay: 10,
};

/** Repeatable pseudo-random integers in [0, n), so two runs build the same data. */
const rng = (seed: number) => {
  let s = seed >>> 0;
  return (n: number) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s % n;
  };
};

const pad = (n: number) => String(n).padStart(6, '0');
const money = (v: Dec) => dec(roundMoney(v));
const value4 = (v: Dec) => v.toDecimalPlaces(4).toFixed(4);
const CHUNK = 5000;

type Row = Record<string, unknown>;
type Delegate = { createMany: (args: { data: Row[] }) => Promise<unknown> };

/** Rows waiting to be written, flushed in foreign-key order. */
class Writer {
  private readonly queues = new Map<string, Row[]>();
  constructor(
    private readonly prisma: PrismaClient,
    private readonly order: string[],
  ) {
    for (const t of order) this.queues.set(t, []);
  }
  add(table: string, row: Row) {
    this.queues.get(table)!.push(row);
  }
  get pending() {
    let n = 0;
    for (const q of this.queues.values()) n += q.length;
    return n;
  }
  async flush() {
    for (const table of this.order) {
      const rows = this.queues.get(table)!;
      const delegate = (this.prisma as unknown as Record<string, Delegate>)[table]!;
      for (let i = 0; i < rows.length; i += CHUNK)
        await delegate.createMany({ data: rows.slice(i, i + CHUNK) });
      rows.length = 0;
    }
  }
}

export interface SeededLoad {
  username: string;
  password: string;
  activeItemCodes: string[];
  counts: Record<string, number>;
}

export const seedLoadData = async (
  prisma: PrismaClient,
  scale: LoadScale = DEFAULT_SCALE,
  log: (msg: string) => void = () => {},
): Promise<SeededLoad> => {
  const rand = rng(20261203);
  const { branch, store, kitchen } = await seedReferenceData(prisma);
  const kg = await prisma.unit.findUniqueOrThrow({ where: { symbol: 'kg' } });
  const pc = await prisma.unit.findUniqueOrThrow({ where: { symbol: 'pc' } });
  const sections = await prisma.section.findMany({ orderBy: { name: 'asc' } });
  const matCats = await prisma.materialCategory.findMany({ orderBy: { name: 'asc' } });
  const waste = await prisma.leftoverAction.findFirstOrThrow({ where: { effect: 'waste' } });
  const meal = await prisma.leftoverAction.findFirstOrThrow({ where: { effect: 'staff_meal' } });
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: SYSTEM_ROLES.admin } });

  // A throwaway login for this database only; it is never printed.
  const password = randomBytes(18).toString('base64url');
  const admin = await prisma.user.create({
    data: {
      name: 'Load test',
      username: 'loadtest',
      roleId: adminRole.id,
      passwordHash: await bcrypt.hash(password, 4),
    },
  });
  const userId = admin.id;

  // ── master data ──
  const itemCats = await Promise.all(
    ['Meals', 'Cakes', 'Snacks', 'Frozen'].map((name) =>
      prisma.itemCategory.create({ data: { name } }),
    ),
  );
  const suppliers = Array.from({ length: 20 }, (_, i) => ({
    id: randomUUID(),
    name: `Load supplier ${i + 1}`,
  }));
  await prisma.supplier.createMany({ data: suppliers });

  const materials = Array.from({ length: scale.materials }, (_, i) => ({
    id: randomUUID(),
    code: `LM-${String(i + 1).padStart(4, '0')}`,
    name: `Load material ${i + 1}`,
    categoryId: matCats[i % matCats.length]!.id,
    baseUnitId: kg.id,
    standardPrice: dec(50 + rand(450)).toFixed(4),
    lowStockLimit: '5',
  }));
  await prisma.material.createMany({ data: materials });
  const price = materials.map((m) => dec(m.standardPrice));

  const items = Array.from({ length: scale.foodItems }, (_, i) => ({
    id: randomUUID(),
    code: `LI-${String(i + 1).padStart(4, '0')}`,
    name: `Load item ${i + 1}`,
    categoryId: itemCats[i % itemCats.length]!.id,
    sectionId: sections[i % sections.length]!.id,
    unitId: pc.id,
    weightPerUnitKg: '0.2',
  }));
  await prisma.foodItem.createMany({ data: items });
  const salePrice = items.map(() => dec(80 + rand(420)));

  // One recipe per item, four materials each.
  const recipeMats = items.map((_, i) => [0, 1, 2, 3].map((k) => (i * 4 + k) % scale.materials));
  const recipes = items.map((it) => ({ id: randomUUID(), foodItemId: it.id, createdById: userId }));
  const versions = recipes.map((r) => ({
    id: randomUUID(),
    recipeId: r.id,
    versionNo: 1,
    isActive: true,
    batchQty: '1',
    batchUnitId: pc.id,
    expectedOutput: '20',
    createdById: userId,
  }));
  const recipeLineIds = versions.map(() => [0, 1, 2, 3].map(() => randomUUID()));
  await prisma.recipe.createMany({ data: recipes });
  await prisma.recipeVersion.createMany({ data: versions });
  await prisma.recipeLine.createMany({
    data: versions.flatMap((v, i) =>
      recipeMats[i]!.map((m, k) => ({
        id: recipeLineIds[i]![k]!,
        versionId: v.id,
        lineNo: k + 1,
        ingredientType: 'material',
        materialId: materials[m]!.id,
        qty: '0.5',
        unitId: kg.id,
        baseQty: '0.5',
      })),
    ),
  });
  log(`master data: ${scale.materials} materials, ${scale.foodItems} food items, recipes`);

  // ── 12 months of transactions ──
  const w = new Writer(prisma, [
    'purchase',
    'purchaseLine',
    'stockLot',
    'production',
    'productionLine',
    'productionLotUse',
    'finishedLot',
    'salesImportRun',
    'salesLine',
    'leftover',
    'stockLedger',
    'finishedLedger',
    'auditLog',
  ]);
  const counter = { purchase: 0, production: 0, sales_run: 0, leftover: 0, 'lot:P': 0, 'lot:F': 0 };
  const counts = { purchaseLines: 0, productions: 0, salesLines: 0, leftovers: 0 };
  const matLot: ({ id: string; cost: Dec } | undefined)[] = [];
  const matBal = materials.map(() => ({ qty: new D(0), value: new D(0) }));
  const itemLot: ({ id: string; cost: Dec } | undefined)[] = [];
  const itemBal = items.map(() => ({ qty: new D(0), value: new D(0) }));
  const base = { branchId: branch.id, storeId: store.id };
  const audit = (entity: string, entityId: string, at: Date, newValue: Row) =>
    w.add('auditLog', {
      userId,
      username: 'loadtest',
      action: 'approve',
      entity,
      entityId,
      newValue,
      createdAt: at,
    });
  const ledgerRow = (bal: { qty: Dec; value: Dec }, row: Row, qty: Dec, cost: Dec) => {
    bal.qty = bal.qty.plus(qty);
    bal.value = bal.value.plus(qty.times(cost));
    return {
      ...base,
      ...row,
      qtyChange: roundQty(qty),
      unitCost: cost.toFixed(6),
      valueChange: value4(qty.times(cost)),
      balanceQty: roundQty(bal.qty),
      balanceValue: value4(bal.value),
      createdById: userId,
    };
  };
  const matLedger = (m: number, row: Row, qty: Dec, cost: Dec) =>
    w.add('stockLedger', {
      materialId: materials[m]!.id,
      ...ledgerRow(matBal[m]!, row, qty, cost),
    });
  const itemLedger = (f: number, row: Row, qty: Dec, cost: Dec) =>
    w.add('finishedLedger', {
      foodItemId: items[f]!.id,
      ...ledgerRow(itemBal[f]!, row, qty, cost),
    });

  const today = toDate(todayDhaka());
  for (let d = scale.days; d >= 1; d--) {
    const date = new Date(today.getTime() - d * 86_400_000);
    const day = isoDate(date);
    const at = new Date(date.getTime() + 10 * 3600_000);

    // Purchases: prices drift a little, every line becomes a lot.
    for (let p = 0; p < scale.purchasesPerDay; p++) {
      const purchaseId = randomUUID();
      const number = `PUR-${pad(++counter.purchase)}`;
      let subtotal = new D(0);
      for (let l = 0; l < scale.linesPerPurchase; l++) {
        const m = rand(scale.materials);
        price[m] = price[m]!.times(dec(995 + rand(11)).dividedBy(1000)).toDecimalPlaces(4);
        const unitCost = price[m]!;
        const qty = dec(20 + rand(80));
        const lineValue = money(qty.times(unitCost));
        subtotal = subtotal.plus(lineValue);
        const lineId = randomUUID();
        const lotId = randomUUID();
        w.add('purchaseLine', {
          id: lineId,
          purchaseId,
          lineNo: l + 1,
          materialId: materials[m]!.id,
          qty: roundQty(qty),
          unitId: kg.id,
          unitPrice: unitCost.toFixed(4),
          baseQty: roundQty(qty),
          basePrice: unitCost.toFixed(6),
          lineValue: lineValue.toFixed(2),
          landedUnitCost: unitCost.toFixed(6),
        });
        w.add('stockLot', {
          id: lotId,
          lotNo: `P-${pad(++counter['lot:P'])}`,
          materialId: materials[m]!.id,
          ...base,
          source: 'purchase',
          sourceId: purchaseId,
          purchaseLineId: lineId,
          supplierId: suppliers[p % suppliers.length]!.id,
          qtyIn: roundQty(qty),
          qtyRemaining: roundQty(qty),
          unitCost: unitCost.toFixed(6),
          receivedDate: date,
        });
        matLot[m] = { id: lotId, cost: unitCost };
        matLedger(
          m,
          { lotId, txnType: 'purchase', txnId: purchaseId, txnRef: number, txnDate: date },
          qty,
          unitCost,
        );
        counts.purchaseLines++;
      }
      w.add('purchase', {
        id: purchaseId,
        number,
        date,
        supplierId: suppliers[p % suppliers.length]!.id,
        ...base,
        status: 'approved',
        subtotal: subtotal.toFixed(2),
        total: subtotal.toFixed(2),
        createdById: userId,
        submittedAt: at,
        approvedById: userId,
        approvedAt: at,
      });
      audit('purchase', purchaseId, at, { number });
    }

    // Productions: the active items in turn, each line drawn from the newest lot.
    for (let k = 0; k < scale.productionsPerDay; k++) {
      const f = ((scale.days - d) * scale.productionsPerDay + k) % scale.activeItems;
      const productionId = randomUUID();
      const number = `PRD-${pad(++counter.production)}`;
      const output = dec(36 + rand(5));
      let total = new D(0);
      recipeMats[f]!.forEach((m, li) => {
        const lineId = randomUUID();
        const qty = dec(1);
        const lot = matLot[m];
        const cost = lot?.cost ?? price[m]!;
        const lineCost = money(qty.times(cost));
        total = total.plus(lineCost);
        w.add('productionLine', {
          id: lineId,
          productionId,
          lineNo: li + 1,
          recipeLineId: recipeLineIds[f]![li]!,
          ingredientType: 'material',
          materialId: materials[m]!.id,
          plannedQty: '1',
          actualQty: '1',
          cost: lineCost.toFixed(2),
        });
        if (!lot) return;
        w.add('productionLotUse', {
          productionLineId: lineId,
          stockLotId: lot.id,
          qty: '1',
          unitCost: cost.toFixed(6),
        });
        matLedger(
          m,
          {
            lotId: lot.id,
            txnType: 'production_use',
            txnId: productionId,
            txnRef: number,
            txnDate: date,
          },
          qty.negated(),
          cost,
        );
      });
      const unitCost = total.dividedBy(output).toDecimalPlaces(6);
      w.add('production', {
        id: productionId,
        number,
        date,
        ...base,
        kitchenId: kitchen.id,
        sectionId: items[f]!.sectionId,
        foodItemId: items[f]!.id,
        recipeVersionId: versions[f]!.id,
        batches: '2',
        plannedOutput: '40',
        actualOutput: roundQty(output),
        status: 'approved',
        costStatus: 'final',
        materialCost: total.toFixed(2),
        totalCost: total.toFixed(2),
        unitCost: unitCost.toFixed(6),
        estimatedCost: roundMoney(total.times('0.97')),
        createdById: userId,
        submittedAt: at,
        approvedById: userId,
        approvedAt: at,
      });
      const lotId = randomUUID();
      w.add('finishedLot', {
        id: lotId,
        lotNo: `F-${pad(++counter['lot:F'])}`,
        foodItemId: items[f]!.id,
        ...base,
        kitchenId: kitchen.id,
        source: 'production',
        productionId,
        qtyIn: roundQty(output),
        qtyRemaining: roundQty(output),
        unitCost: unitCost.toFixed(6),
        producedDate: date,
      });
      itemLot[f] = { id: lotId, cost: unitCost };
      itemLedger(
        f,
        { lotId, txnType: 'production', txnId: productionId, txnRef: number, txnDate: date },
        output,
        unitCost,
      );
      audit('production', productionId, at, { number });
      counts.productions++;
    }

    // Sales: one imported file a day, COGS at the newest lot cost.
    const runId = randomUUID();
    const runNo = `SIR-${pad(++counter.sales_run)}`;
    for (let i = 0; i < scale.salesLinesPerDay; i++) {
      const f = rand(scale.activeItems);
      const lot = itemLot[f];
      const qty = dec(1 + rand(3));
      const cost = lot?.cost ?? new D(0);
      const lineId = randomUUID();
      const receipt = `R${day}-${Math.floor(i / 3)}`;
      w.add('salesLine', {
        id: lineId,
        runId,
        dedupKey: `load|${day}|${i}`,
        source: 'csv',
        externalSaleId: receipt,
        lineNo: (i % 3) + 1,
        receiptNo: receipt,
        saleDate: date,
        saleTime: '13:00',
        ...base,
        kitchenId: kitchen.id,
        itemCode: items[f]!.code,
        itemName: items[f]!.name,
        mappingKey: `CODE:${items[f]!.code}`,
        foodItemId: items[f]!.id,
        qty: roundQty(qty),
        unitPrice: salePrice[f]!.toFixed(2),
        netAmount: roundMoney(qty.times(salePrice[f]!)),
        status: 'posted',
        cogs: roundMoney(qty.times(cost)),
        postedAt: at,
      });
      if (lot)
        itemLedger(
          f,
          { lotId: lot.id, txnType: 'sale', txnId: lineId, txnRef: runNo, txnDate: date },
          qty.negated(),
          cost,
        );
      counts.salesLines++;
    }
    w.add('salesImportRun', {
      id: runId,
      number: runNo,
      source: 'csv',
      status: 'completed',
      fileName: `till-${day}.csv`,
      startedAt: at,
      finishedAt: at,
      createdById: userId,
      linesRead: scale.salesLinesPerDay,
      imported: scale.salesLinesPerDay,
    });
    audit('sales_import_run', runId, at, { number: runNo });

    // Leftovers: waste and staff meals, posted at the newest lot cost.
    for (let i = 0; i < scale.leftoversPerDay; i++) {
      const f = rand(scale.activeItems);
      const lot = itemLot[f];
      if (!lot) continue;
      const isWaste = i % 2 === 0;
      const id = randomUUID();
      const number = `LFT-${pad(++counter.leftover)}`;
      const qty = dec(1 + rand(2));
      w.add('leftover', {
        id,
        number,
        date,
        ...base,
        kitchenId: kitchen.id,
        foodItemId: items[f]!.id,
        qty: roundQty(qty),
        actionId: (isWaste ? waste : meal).id,
        effect: isWaste ? 'waste' : 'staff_meal',
        status: 'saved',
        cost: roundMoney(qty.times(lot.cost)),
        postedAt: at,
        createdById: userId,
      });
      itemLedger(
        f,
        {
          lotId: lot.id,
          txnType: isWaste ? 'waste' : 'staff_meal',
          txnId: id,
          txnRef: number,
          txnDate: date,
        },
        qty.negated(),
        lot.cost,
      );
      counts.leftovers++;
    }

    if (w.pending > 40_000) await w.flush();
    if (d % 30 === 0) log(`… ${day}`);
  }
  await w.flush();

  // What is left in each lot, then current stock from the lots. Lots are clamped at zero, since
  // stock never goes negative (BR-12); this is timing data, so ledger balances are not reconciled.
  await prisma.$executeRaw`
    UPDATE stock_lots l SET "qtyRemaining" = GREATEST(l."qtyIn" - u.used, 0)
    FROM (SELECT "stockLotId", SUM(qty) AS used FROM production_lot_uses GROUP BY "stockLotId") u
    WHERE u."stockLotId" = l.id`;
  await prisma.$executeRaw`
    UPDATE finished_lots l SET "qtyRemaining" = GREATEST(l."qtyIn" + o.moved, 0)
    FROM (SELECT "lotId", SUM("qtyChange") AS moved FROM finished_ledger
          WHERE "txnType" <> 'production' GROUP BY "lotId") o
    WHERE o."lotId" = l.id`;
  await prisma.$executeRaw`
    INSERT INTO material_stocks ("materialId", "storeId", qty, value, "updatedAt")
    SELECT "materialId", "storeId", SUM("qtyRemaining"), SUM("qtyRemaining" * "unitCost"), now()
    FROM stock_lots GROUP BY "materialId", "storeId"`;
  await prisma.$executeRaw`
    INSERT INTO finished_stocks ("foodItemId", "storeId", qty, value, "updatedAt")
    SELECT "foodItemId", "storeId", SUM("qtyRemaining"), SUM("qtyRemaining" * "unitCost"), now()
    FROM finished_lots GROUP BY "foodItemId", "storeId"`;
  for (const [key, value] of Object.entries(counter))
    await prisma.counter.upsert({ where: { key }, update: { value }, create: { key, value } });
  await prisma.$executeRawUnsafe('ANALYZE');

  return {
    username: admin.username,
    password,
    activeItemCodes: items.slice(0, scale.activeItems).map((i) => i.code),
    counts: { ...counts, purchases: counter.purchase, salesRuns: counter.sales_run },
  };
};
