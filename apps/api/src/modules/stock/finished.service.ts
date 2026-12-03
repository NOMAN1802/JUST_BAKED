/**
 * The ONLY code that writes finished-food lots, the finished ledger and finished stock (FR-FGS-01/02).
 * Same rules as raw materials (stock.service.ts): it runs inside the caller's transaction, locks the
 * item's stock row first (SELECT … FOR UPDATE) and consumes the oldest lot first (BR-03).
 */
import type { FinishedTxnType } from '@jb/contracts';
import {
  alertTransition,
  consumeFifo,
  dec,
  DomainError,
  type Dec,
  type DecimalInput,
} from '@jb/domain';
import { nextNumber } from '../../lib/numbering';
import type { Db } from '../../lib/prisma';
import { notifyRoles } from '../notifications/notify';
import type { LotReturn } from './stock.service';

export interface FinishedMovement {
  foodItemId: string;
  storeId: string;
  branchId: string;
  txnType: FinishedTxnType;
  txnId: string;
  txnRef: string;
  txnDate: Date;
  userId: string | null;
}

const money4 = (v: Dec) => v.toDecimalPlaces(4);
const qty3 = (v: Dec) => v.toDecimalPlaces(3);

/** Locks (creating if needed) the item's finished stock row and returns its balance. */
export const lockFinished = async (tx: Db, foodItemId: string, storeId: string) => {
  await tx.$executeRaw`
    INSERT INTO finished_stocks ("foodItemId", "storeId", qty, value, "updatedAt")
    VALUES (${foodItemId}::uuid, ${storeId}::uuid, 0, 0, now())
    ON CONFLICT DO NOTHING`;
  const rows = await tx.$queryRaw<{ qty: string; value: string }[]>`
    SELECT qty::text AS qty, value::text AS value FROM finished_stocks
    WHERE "foodItemId" = ${foodItemId}::uuid AND "storeId" = ${storeId}::uuid
    FOR UPDATE`;
  return { qty: dec(rows[0]!.qty), value: dec(rows[0]!.value) };
};

const save = (tx: Db, m: FinishedMovement, qty: Dec, value: Dec) =>
  tx.finishedStock.update({
    where: { foodItemId_storeId: { foodItemId: m.foodItemId, storeId: m.storeId } },
    data: { qty: qty.toFixed(3), value: money4(value).toFixed(4) },
  });

interface LedgerRow {
  lotId: string;
  qty: Dec;
  unitCost: Dec;
  balanceQty: Dec;
  balanceValue: Dec;
  /** Defaults to qty × unit cost; a cost adjustment moves value without quantity. */
  value?: Dec;
}

const ledgerData = (m: FinishedMovement, row: LedgerRow) => ({
  foodItemId: m.foodItemId,
  branchId: m.branchId,
  storeId: m.storeId,
  lotId: row.lotId,
  txnType: m.txnType,
  txnId: m.txnId,
  txnRef: m.txnRef,
  txnDate: m.txnDate,
  qtyChange: qty3(row.qty).toFixed(3),
  unitCost: row.unitCost.toFixed(6),
  valueChange: money4(row.value ?? row.qty.times(row.unitCost)).toFixed(4),
  balanceQty: qty3(row.balanceQty).toFixed(3),
  balanceValue: money4(row.balanceValue).toFixed(4),
  createdById: m.userId,
});

const ledger = (tx: Db, m: FinishedMovement, row: LedgerRow) =>
  tx.finishedLedger.create({ data: ledgerData(m, row) });

/** The item's lots with stock left, oldest first (BR-03), locked for the caller's transaction. */
const lockedLots = (tx: Db, foodItemId: string, storeId: string) =>
  tx.$queryRaw<
    { id: string; lotNo: string; qtyRemaining: string; unitCost: string; producedDate: Date }[]
  >`
    SELECT id, "lotNo", "qtyRemaining"::text AS "qtyRemaining", "unitCost"::text AS "unitCost", "producedDate"
    FROM finished_lots
    WHERE "foodItemId" = ${foodItemId}::uuid AND "storeId" = ${storeId}::uuid AND "qtyRemaining" > 0
    ORDER BY "producedDate", "createdAt", "lotNo"
    FOR UPDATE`;

/** BR-12: names the item and what is available when finished stock is short. */
const shortageError = async (tx: Db, e: unknown, foodItemId: string, have: Dec, need: Dec) => {
  if (!(e instanceof DomainError && e.code === 'INSUFFICIENT_STOCK')) return e;
  const item = await tx.foodItem.findUnique({ where: { id: foodItemId }, include: { unit: true } });
  const unit = item?.unit.symbol ?? '';
  return new DomainError(
    'INSUFFICIENT_STOCK',
    `Not enough ${item?.name ?? 'finished stock'}: ${have.toString()} ${unit} available, ${need.toString()} ${unit} needed`,
    { ...e.details, foodItemId, unit },
  );
};

export interface ReceiveFinishedInput extends FinishedMovement {
  qty: DecimalInput;
  unitCost: DecimalInput;
  kitchenId: string | null;
  productionId: string | null;
  /** production, conversion of another item's leftovers (FR-LFT-03), or a sales return (FR-SAL-08). */
  source: 'production' | 'conversion' | 'return';
}

/** FR-PRD-08: adds produced food as a new lot at the production's unit cost. */
export const receiveFinished = async (tx: Db, m: ReceiveFinishedInput) => {
  const qty = dec(m.qty);
  const unitCost = dec(m.unitCost);
  if (qty.lte(0)) throw new DomainError('INVALID_INPUT', 'Output must be greater than zero');
  const stock = await lockFinished(tx, m.foodItemId, m.storeId);
  const lot = await tx.finishedLot.create({
    data: {
      lotNo: await nextNumber(tx, 'lot:F', 'F-'),
      foodItemId: m.foodItemId,
      branchId: m.branchId,
      storeId: m.storeId,
      kitchenId: m.kitchenId,
      source: m.source,
      productionId: m.productionId,
      qtyIn: qty.toFixed(3),
      qtyRemaining: qty.toFixed(3),
      unitCost: unitCost.toFixed(6),
      producedDate: m.txnDate,
    },
  });
  const balanceQty = stock.qty.plus(qty);
  const balanceValue = stock.value.plus(qty.times(unitCost));
  await ledger(tx, m, { lotId: lot.id, qty, unitCost, balanceQty, balanceValue });
  await save(tx, m, balanceQty, balanceValue);
  await checkFinishedAlert(tx, m.foodItemId, m.storeId, balanceQty);
  return lot;
};

/**
 * Takes finished food out, oldest lot first (BR-03). Throws INSUFFICIENT_STOCK when short (BR-12),
 * unless `allowShortage` (imported sales only, FR-SAL-07): then it takes what there is and returns
 * the shortage. Stock never goes below zero.
 */
export const consumeFinished = async (
  tx: Db,
  m: FinishedMovement & { qty: DecimalInput; allowShortage?: boolean },
) => {
  const stock = await lockFinished(tx, m.foodItemId, m.storeId);
  const lots = await lockedLots(tx, m.foodItemId, m.storeId);
  let result;
  try {
    result = consumeFifo(
      lots.map((l, i) => ({
        id: l.id,
        lotNo: String(i).padStart(8, '0'),
        receivedDate: l.producedDate.toISOString(),
        qtyRemaining: l.qtyRemaining,
        unitCost: l.unitCost,
      })),
      m.qty,
      { allowShortage: m.allowShortage },
    );
  } catch (e) {
    throw await shortageError(tx, e, m.foodItemId, stock.qty, dec(m.qty));
  }
  let balanceQty = stock.qty;
  let balanceValue = stock.value;
  const lotNoById = new Map(lots.map((l) => [l.id, l.lotNo]));
  for (const a of result.allocations) {
    const after = result.lotsAfter.find((l) => l.id === a.lotId)!;
    await tx.finishedLot.update({
      where: { id: a.lotId },
      data: { qtyRemaining: after.qtyRemaining.toFixed(3) },
    });
    balanceQty = balanceQty.minus(a.qty);
    balanceValue = balanceValue.minus(a.cost);
    await ledger(tx, m, {
      lotId: a.lotId,
      qty: a.qty.negated(),
      unitCost: a.unitCost,
      balanceQty,
      balanceValue,
    });
  }
  await save(tx, m, balanceQty, balanceValue);
  await checkFinishedAlert(tx, m.foodItemId, m.storeId, balanceQty);
  return {
    allocations: result.allocations.map((a) => ({ ...a, lotNo: lotNoById.get(a.lotId)! })),
    totalCost: result.totalCost,
    shortageQty: result.shortageQty,
  };
};

export interface FinishedTake {
  txnId: string;
  txnRef: string;
  txnDate: Date;
  qty: DecimalInput;
}

/**
 * NFR-01: several takes of one item at once (a sales import), with the same FIFO and results as
 * calling consumeFinished for each take in order, but one lock, one read of the lots and one bulk
 * ledger write. The low-stock alert is checked once, on the final balance.
 */
export const consumeFinishedMany = async (
  tx: Db,
  m: Omit<FinishedMovement, 'txnId' | 'txnRef' | 'txnDate'>,
  takes: readonly FinishedTake[],
  options: { allowShortage?: boolean } = {},
) => {
  if (!takes.length) return [];
  const stock = await lockFinished(tx, m.foodItemId, m.storeId);
  const locked = await lockedLots(tx, m.foodItemId, m.storeId);
  const lotNoById = new Map(locked.map((l) => [l.id, l.lotNo]));
  let lots = locked.map((l, i) => ({
    id: l.id,
    lotNo: String(i).padStart(8, '0'),
    receivedDate: l.producedDate.toISOString(),
    qtyRemaining: dec(l.qtyRemaining),
    unitCost: l.unitCost,
  }));
  let balanceQty = stock.qty;
  let balanceValue = stock.value;
  const left = new Map<string, Dec>();
  const rows: ReturnType<typeof ledgerData>[] = [];
  const results = [];
  for (const t of takes) {
    let r;
    try {
      r = consumeFifo(lots, t.qty, options);
    } catch (e) {
      throw await shortageError(tx, e, m.foodItemId, balanceQty, dec(t.qty));
    }
    const after = new Map(r.lotsAfter.map((l) => [l.id, l.qtyRemaining]));
    lots = lots.map((l) => ({ ...l, qtyRemaining: after.get(l.id)! }));
    const move = { ...m, txnId: t.txnId, txnRef: t.txnRef, txnDate: t.txnDate };
    for (const a of r.allocations) {
      left.set(a.lotId, after.get(a.lotId)!);
      balanceQty = balanceQty.minus(a.qty);
      balanceValue = balanceValue.minus(a.cost);
      rows.push(
        ledgerData(move, {
          lotId: a.lotId,
          qty: a.qty.negated(),
          unitCost: a.unitCost,
          balanceQty,
          balanceValue,
        }),
      );
    }
    results.push({
      allocations: r.allocations.map((a) => ({ ...a, lotNo: lotNoById.get(a.lotId)! })),
      totalCost: r.totalCost,
      shortageQty: r.shortageQty,
    });
  }
  for (const [id, qty] of left)
    await tx.finishedLot.update({ where: { id }, data: { qtyRemaining: qty.toFixed(3) } });
  for (let i = 0; i < rows.length; i += 1000)
    await tx.finishedLedger.createMany({ data: rows.slice(i, i + 1000) });
  await tx.finishedStock.update({
    where: { foodItemId_storeId: { foodItemId: m.foodItemId, storeId: m.storeId } },
    data: { qty: balanceQty.toFixed(3), value: money4(balanceValue).toFixed(4) },
  });
  await checkFinishedAlert(tx, m.foodItemId, m.storeId, balanceQty);
  return results;
};

/** FR-PRD-10: puts finished food back into the lots it was taken from. */
export const returnFinishedToLots = async (
  tx: Db,
  returns: readonly LotReturn[],
  m: FinishedMovement,
) => {
  if (!returns.length) return;
  const stock = await lockFinished(tx, m.foodItemId, m.storeId);
  let balanceQty = stock.qty;
  let balanceValue = stock.value;
  for (const r of returns) {
    const [lot] = await tx.$queryRaw<
      { foodItemId: string; lotNo: string; qtyIn: string; qtyRemaining: string; unitCost: string }[]
    >`
      SELECT "foodItemId"::text AS "foodItemId", "lotNo", "qtyIn"::text AS "qtyIn",
        "qtyRemaining"::text AS "qtyRemaining", "unitCost"::text AS "unitCost"
      FROM finished_lots WHERE id = ${r.lotId}::uuid FOR UPDATE`;
    const qty = dec(r.qty);
    if (!lot || lot.foodItemId !== m.foodItemId)
      throw new DomainError('INVALID_INPUT', 'The finished lot to return to was not found');
    const after = dec(lot.qtyRemaining).plus(qty);
    if (qty.lte(0) || after.gt(lot.qtyIn))
      throw new DomainError('INVALID_INPUT', `Cannot return ${qty.toString()} to lot ${lot.lotNo}`);
    await tx.finishedLot.update({
      where: { id: r.lotId },
      data: { qtyRemaining: after.toFixed(3) },
    });
    const unitCost = dec(lot.unitCost);
    balanceQty = balanceQty.plus(qty);
    balanceValue = balanceValue.plus(qty.times(unitCost));
    await ledger(tx, m, { lotId: r.lotId, qty, unitCost, balanceQty, balanceValue });
  }
  await save(tx, m, balanceQty, balanceValue);
  await checkFinishedAlert(tx, m.foodItemId, m.storeId, balanceQty);
};

/**
 * FR-PRD-10: takes a whole lot back out (a reversed production's output). Refused once any of the
 * lot has been used, so a reversal never leaves another record pointing at stock that is gone.
 */
export const removeUnusedFinishedLot = async (tx: Db, lotId: string, m: FinishedMovement) => {
  const stock = await lockFinished(tx, m.foodItemId, m.storeId);
  const [lot] = await tx.$queryRaw<
    { lotNo: string; qtyIn: string; qtyRemaining: string; unitCost: string }[]
  >`
    SELECT "lotNo", "qtyIn"::text AS "qtyIn", "qtyRemaining"::text AS "qtyRemaining", "unitCost"::text AS "unitCost"
    FROM finished_lots WHERE id = ${lotId}::uuid FOR UPDATE`;
  if (!lot) throw new DomainError('INVALID_INPUT', 'Finished lot not found');
  if (!dec(lot.qtyIn).eq(lot.qtyRemaining)) {
    throw new DomainError(
      'INVALID_INPUT',
      `Lot ${lot.lotNo} has already been used, so it cannot be taken back`,
      { lotNo: lot.lotNo },
    );
  }
  const qty = dec(lot.qtyRemaining);
  const unitCost = dec(lot.unitCost);
  const balanceQty = stock.qty.minus(qty);
  const balanceValue = stock.value.minus(qty.times(unitCost));
  await tx.finishedLot.update({ where: { id: lotId }, data: { qtyRemaining: '0' } });
  await ledger(tx, m, { lotId, qty: qty.negated(), unitCost, balanceQty, balanceValue });
  await save(tx, m, balanceQty, balanceValue);
  await checkFinishedAlert(tx, m.foodItemId, m.storeId, balanceQty);
};

/**
 * FR-FGS-03: like FR-STK-08, for food items that have a low-stock limit. Items without a limit
 * never alert (selling out every day is normal for most of them).
 */
export const checkFinishedAlert = async (tx: Db, foodItemId: string, storeId: string, qty: Dec) => {
  const item = await tx.foodItem.findUniqueOrThrow({
    where: { id: foodItemId },
    include: { unit: true },
  });
  const current = await tx.stockAlert.findFirst({
    where: { objectType: 'food_item', objectId: foodItemId, storeId, status: 'active' },
  });
  const limit = item.lowStockLimit ? dec(item.lowStockLimit.toFixed()) : null;
  const t = limit
    ? alertTransition(
        (current?.type as 'low' | 'out' | undefined) ?? null,
        qty,
        limit.gt(0) ? limit : null,
      )
    : { next: null, action: current ? ('resolve' as const) : ('none' as const) };
  if (t.action === 'none') return;
  if (current) {
    await tx.stockAlert.update({
      where: { id: current.id },
      data: { status: 'resolved', resolvedAt: new Date() },
    });
  }
  if (t.next) {
    await tx.stockAlert.create({
      data: {
        objectType: 'food_item',
        objectId: foodItemId,
        storeId,
        type: t.next,
        qtyAtRaise: qty.toFixed(3),
        limit: (limit ?? dec(0)).toFixed(3),
      },
    });
  }
  if (t.action === 'raise' || t.action === 'escalate') {
    const out = t.next === 'out';
    await notifyRoles(tx, out ? 'out_of_stock' : 'low_stock', {
      title: out ? `${item.name} is sold out` : `${item.name} is running low`,
      body: out
        ? 'Finished stock is zero.'
        : `${qty.toString()} ${item.unit.symbol} left (limit ${limit!.toString()} ${item.unit.symbol}).`,
      link: `/finished-stock?item=${item.id}`,
      entity: 'food_item',
      entityId: item.id,
    });
  }
};

/**
 * FR-CST-02: restates the unit cost of what is still in a lot (an oil share added when the batch
 * closes, or material returned). Quantity is unchanged; the value difference is written to the
 * ledger as a cost adjustment. Stock already used keeps the cost it left at.
 */
export const revalueFinishedLot = async (
  tx: Db,
  lotId: string,
  newUnitCost: DecimalInput,
  m: FinishedMovement,
) => {
  const stock = await lockFinished(tx, m.foodItemId, m.storeId);
  const [lot] = await tx.$queryRaw<{ qtyRemaining: string; unitCost: string }[]>`
    SELECT "qtyRemaining"::text AS "qtyRemaining", "unitCost"::text AS "unitCost"
    FROM finished_lots WHERE id = ${lotId}::uuid FOR UPDATE`;
  if (!lot) throw new DomainError('INVALID_INPUT', 'Finished lot not found');
  const unitCost = dec(newUnitCost).toDecimalPlaces(6);
  await tx.finishedLot.update({ where: { id: lotId }, data: { unitCost: unitCost.toFixed(6) } });
  const qty = dec(lot.qtyRemaining);
  const delta = qty.times(unitCost.minus(lot.unitCost));
  if (qty.isZero() || delta.isZero()) return delta;
  const balanceValue = stock.value.plus(delta);
  await ledger(tx, m, {
    lotId,
    qty: dec(0),
    unitCost,
    balanceQty: stock.qty,
    balanceValue,
    value: delta,
  });
  await save(tx, m, stock.qty, balanceValue);
  return delta;
};
