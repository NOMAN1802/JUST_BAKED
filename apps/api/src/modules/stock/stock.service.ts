/**
 * The ONLY code that writes stock lots, the stock ledger and current stock (FR-STK-03, NFR-03/04).
 * Every function runs inside the caller's transaction and first locks the material's stock row
 * (SELECT … FOR UPDATE), so two users can never consume the same lot twice.
 */
import type { StockTxnType } from '@jb/contracts';
import {
  alertTransition,
  consumeFifo,
  D,
  dec,
  DomainError,
  type Dec,
  type DecimalInput,
} from '@jb/domain';
import { nextNumber } from '../../lib/numbering';
import type { Db } from '../../lib/prisma';
import { notifyRoles } from '../notifications/notify';

export interface Movement {
  materialId: string;
  storeId: string;
  branchId: string;
  txnType: StockTxnType;
  /** The record that causes the movement, and its number (for the ledger). */
  txnId: string;
  txnRef: string;
  txnDate: Date;
  userId: string | null;
}

const money4 = (v: Dec) => v.toDecimalPlaces(4);
const qty3 = (v: Dec) => v.toDecimalPlaces(3);

/** Locks (creating if needed) the material's stock row and returns the current balance. */
export const lockStock = async (tx: Db, materialId: string, storeId: string) => {
  await tx.$executeRaw`
    INSERT INTO material_stocks ("materialId", "storeId", qty, value, "updatedAt")
    VALUES (${materialId}::uuid, ${storeId}::uuid, 0, 0, now())
    ON CONFLICT DO NOTHING`;
  const rows = await tx.$queryRaw<{ qty: string; value: string }[]>`
    SELECT qty::text AS qty, value::text AS value FROM material_stocks
    WHERE "materialId" = ${materialId}::uuid AND "storeId" = ${storeId}::uuid
    FOR UPDATE`;
  return { qty: dec(rows[0]!.qty), value: dec(rows[0]!.value) };
};

const saveStock = (tx: Db, materialId: string, storeId: string, qty: Dec, value: Dec) =>
  tx.materialStock.update({
    where: { materialId_storeId: { materialId, storeId } },
    data: { qty: qty.toFixed(3), value: money4(value).toFixed(4) },
  });

const ledger = (
  tx: Db,
  m: Movement,
  row: {
    lotId: string | null;
    qtyChange: Dec;
    unitCost: Dec;
    valueChange: Dec;
    balanceQty: Dec;
    balanceValue: Dec;
  },
) =>
  tx.stockLedger.create({
    data: {
      materialId: m.materialId,
      branchId: m.branchId,
      storeId: m.storeId,
      lotId: row.lotId,
      txnType: m.txnType,
      txnId: m.txnId,
      txnRef: m.txnRef,
      txnDate: m.txnDate,
      qtyChange: qty3(row.qtyChange).toFixed(3),
      unitCost: row.unitCost.toFixed(6),
      valueChange: money4(row.valueChange).toFixed(4),
      balanceQty: qty3(row.balanceQty).toFixed(3),
      balanceValue: money4(row.balanceValue).toFixed(4),
      createdById: m.userId,
    },
  });

export interface ReceiveInput extends Movement {
  qty: DecimalInput;
  unitCost: DecimalInput;
  source: 'purchase' | 'opening' | 'adjustment' | 'return';
  sourceId?: string;
  purchaseLineId?: string;
  supplierId?: string;
}

const LOT_PREFIX: Record<ReceiveInput['source'], string> = {
  purchase: 'P',
  opening: 'O',
  adjustment: 'A',
  return: 'R',
};

/** Adds stock as a new price-tagged lot (FR-PUR-04). */
export const receive = async (tx: Db, m: ReceiveInput) => {
  const qty = dec(m.qty);
  const unitCost = dec(m.unitCost);
  if (qty.lte(0))
    throw new DomainError('INVALID_INPUT', 'Quantity to receive must be greater than zero');
  const stock = await lockStock(tx, m.materialId, m.storeId);
  const prefix = LOT_PREFIX[m.source];
  const lot = await tx.stockLot.create({
    data: {
      lotNo: await nextNumber(tx, `lot:${prefix}`, `${prefix}-`),
      materialId: m.materialId,
      branchId: m.branchId,
      storeId: m.storeId,
      source: m.source,
      sourceId: m.sourceId ?? null,
      purchaseLineId: m.purchaseLineId ?? null,
      supplierId: m.supplierId ?? null,
      qtyIn: qty.toFixed(3),
      qtyRemaining: qty.toFixed(3),
      unitCost: unitCost.toFixed(6),
      receivedDate: m.txnDate,
    },
  });
  const value = qty.times(unitCost);
  const balanceQty = stock.qty.plus(qty);
  const balanceValue = stock.value.plus(value);
  await ledger(tx, m, {
    lotId: lot.id,
    qtyChange: qty,
    unitCost,
    valueChange: value,
    balanceQty,
    balanceValue,
  });
  await saveStock(tx, m.materialId, m.storeId, balanceQty, balanceValue);
  await checkAlert(tx, m.materialId, m.storeId, balanceQty);
  return lot;
};

export interface ConsumeInput extends Movement {
  qty: DecimalInput;
  /** FR-SAL-07 only: allow a shortage instead of failing. */
  allowShortage?: boolean;
}

/** Takes stock out, oldest lot first (BR-03). Throws INSUFFICIENT_STOCK when short (FR-STK-07). */
export const consume = async (tx: Db, m: ConsumeInput) => {
  const stock = await lockStock(tx, m.materialId, m.storeId);
  const lots = await tx.$queryRaw<
    { id: string; lotNo: string; qtyRemaining: string; unitCost: string; receivedDate: Date }[]
  >`
    SELECT id, "lotNo", "qtyRemaining"::text AS "qtyRemaining", "unitCost"::text AS "unitCost", "receivedDate"
    FROM stock_lots
    WHERE "materialId" = ${m.materialId}::uuid AND "storeId" = ${m.storeId}::uuid AND "qtyRemaining" > 0
    ORDER BY "receivedDate", "createdAt", "lotNo"
    FOR UPDATE`;

  let result;
  try {
    // Lots are already in FIFO order; the index keeps that order inside the domain sort.
    result = consumeFifo(
      lots.map((l, i) => ({
        id: l.id,
        lotNo: String(i).padStart(8, '0'),
        receivedDate: l.receivedDate.toISOString(),
        qtyRemaining: l.qtyRemaining,
        unitCost: l.unitCost,
      })),
      m.qty,
      { allowShortage: m.allowShortage },
    );
  } catch (e) {
    if (e instanceof DomainError && e.code === 'INSUFFICIENT_STOCK') {
      const material = await tx.material.findUnique({
        where: { id: m.materialId },
        include: { baseUnit: true },
      });
      const unit = material?.baseUnit.symbol ?? '';
      throw new DomainError(
        'INSUFFICIENT_STOCK',
        `Not enough ${material?.name ?? 'stock'}: ${stock.qty.toString()} ${unit} available, ${dec(m.qty).toString()} ${unit} needed`,
        { ...e.details, materialId: m.materialId, materialCode: material?.code, unit },
      );
    }
    throw e;
  }

  let balanceQty = stock.qty;
  let balanceValue = stock.value;
  const lotNoById = new Map(lots.map((l) => [l.id, l.lotNo]));
  for (const a of result.allocations) {
    const after = result.lotsAfter.find((l) => l.id === a.lotId)!;
    await tx.stockLot.update({
      where: { id: a.lotId },
      data: { qtyRemaining: after.qtyRemaining.toFixed(3) },
    });
    balanceQty = balanceQty.minus(a.qty);
    balanceValue = balanceValue.minus(a.cost);
    await ledger(tx, m, {
      lotId: a.lotId,
      qtyChange: a.qty.negated(),
      unitCost: a.unitCost,
      valueChange: a.cost.negated(),
      balanceQty,
      balanceValue,
    });
  }
  await saveStock(tx, m.materialId, m.storeId, balanceQty, balanceValue);
  await checkAlert(tx, m.materialId, m.storeId, balanceQty);
  return {
    allocations: result.allocations.map((a) => ({ ...a, lotNo: lotNoById.get(a.lotId)! })),
    totalCost: result.totalCost,
    shortageQty: result.shortageQty,
  };
};

export interface LotReturn {
  lotId: string;
  qty: DecimalInput;
}

/**
 * FR-PRD-10 / FR-LFT-05: puts quantity back into the lots it was taken from, at their own cost.
 * A lot can never end up holding more than it received.
 */
export const returnToLots = async (tx: Db, returns: readonly LotReturn[], m: Movement) => {
  if (!returns.length) return;
  const stock = await lockStock(tx, m.materialId, m.storeId);
  let balanceQty = stock.qty;
  let balanceValue = stock.value;
  for (const r of returns) {
    const [lot] = await tx.$queryRaw<
      { materialId: string; lotNo: string; qtyIn: string; qtyRemaining: string; unitCost: string }[]
    >`
      SELECT "materialId"::text AS "materialId", "lotNo", "qtyIn"::text AS "qtyIn",
        "qtyRemaining"::text AS "qtyRemaining", "unitCost"::text AS "unitCost"
      FROM stock_lots WHERE id = ${r.lotId}::uuid FOR UPDATE`;
    const qty = dec(r.qty);
    if (!lot || lot.materialId !== m.materialId)
      throw new DomainError('INVALID_INPUT', 'The stock lot to return to was not found');
    const after = dec(lot.qtyRemaining).plus(qty);
    if (qty.lte(0) || after.gt(lot.qtyIn))
      throw new DomainError('INVALID_INPUT', `Cannot return ${qty.toString()} to lot ${lot.lotNo}`);
    await tx.stockLot.update({ where: { id: r.lotId }, data: { qtyRemaining: after.toFixed(3) } });
    const unitCost = dec(lot.unitCost);
    balanceQty = balanceQty.plus(qty);
    balanceValue = balanceValue.plus(qty.times(unitCost));
    await ledger(tx, m, {
      lotId: r.lotId,
      qtyChange: qty,
      unitCost,
      valueChange: qty.times(unitCost),
      balanceQty,
      balanceValue,
    });
  }
  await saveStock(tx, m.materialId, m.storeId, balanceQty, balanceValue);
  await checkAlert(tx, m.materialId, m.storeId, balanceQty);
};

/**
 * Restates a lot that nothing has used yet (opening stock correction, purchase reversal):
 * writes the old quantity out and the new one in, so the ledger shows both.
 */
export const restateLot = async (
  tx: Db,
  lotId: string,
  newQty: DecimalInput,
  newUnitCost: DecimalInput,
  m: Movement,
) => {
  const lot = await tx.stockLot.findUniqueOrThrow({ where: { id: lotId } });
  const stock = await lockStock(tx, lot.materialId, lot.storeId);
  const [locked] = await tx.$queryRaw<{ qtyIn: string; qtyRemaining: string; unitCost: string }[]>`
    SELECT "qtyIn"::text AS "qtyIn", "qtyRemaining"::text AS "qtyRemaining", "unitCost"::text AS "unitCost"
    FROM stock_lots WHERE id = ${lotId}::uuid FOR UPDATE`;
  if (!dec(locked!.qtyIn).eq(locked!.qtyRemaining)) {
    throw new DomainError(
      'INVALID_INPUT',
      `Lot ${lot.lotNo} has already been used, so it cannot be changed`,
      { lotNo: lot.lotNo },
    );
  }
  const oldQty = dec(locked!.qtyIn);
  const oldCost = dec(locked!.unitCost);
  const qty = dec(newQty);
  const cost = dec(newUnitCost);

  let balanceQty = stock.qty.minus(oldQty);
  let balanceValue = stock.value.minus(oldQty.times(oldCost));
  if (oldQty.gt(0)) {
    await ledger(tx, m, {
      lotId,
      qtyChange: oldQty.negated(),
      unitCost: oldCost,
      valueChange: oldQty.times(oldCost).negated(),
      balanceQty,
      balanceValue,
    });
  }
  if (qty.gt(0)) {
    balanceQty = balanceQty.plus(qty);
    balanceValue = balanceValue.plus(qty.times(cost));
    await ledger(tx, m, {
      lotId,
      qtyChange: qty,
      unitCost: cost,
      valueChange: qty.times(cost),
      balanceQty,
      balanceValue,
    });
  }
  await tx.stockLot.update({
    where: { id: lotId },
    data: { qtyIn: qty.toFixed(3), qtyRemaining: qty.toFixed(3), unitCost: cost.toFixed(6) },
  });
  await saveStock(tx, lot.materialId, lot.storeId, balanceQty, balanceValue);
  await checkAlert(tx, lot.materialId, lot.storeId, balanceQty);
};

/** The cost to use for stock found in a count: the newest lot's cost, else the usual price. */
export const replacementCost = async (
  tx: Db,
  materialId: string,
  storeId: string,
): Promise<Dec> => {
  const lot = await tx.stockLot.findFirst({
    where: { materialId, storeId },
    orderBy: [{ receivedDate: 'desc' }, { createdAt: 'desc' }],
  });
  if (lot) return dec(lot.unitCost.toFixed());
  const material = await tx.material.findUniqueOrThrow({ where: { id: materialId } });
  return dec(material.standardPrice.toFixed());
};

/**
 * FR-STK-08 / AT-08: one active alert per material and store, raised when stock reaches the
 * limit, escalated at zero, never repeated while active, resolved when stock rises above the limit.
 */
export const checkAlert = async (tx: Db, materialId: string, storeId: string, qty: Dec) => {
  const material = await tx.material.findUniqueOrThrow({
    where: { id: materialId },
    include: { baseUnit: true },
  });
  const current = await tx.stockAlert.findFirst({
    where: { objectType: 'material', objectId: materialId, storeId, status: 'active' },
  });
  const limit = dec(material.lowStockLimit.toFixed());
  const t = alertTransition(
    (current?.type as 'low' | 'out' | undefined) ?? null,
    qty,
    limit.gt(0) ? limit : null,
  );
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
        objectType: 'material',
        objectId: materialId,
        storeId,
        type: t.next,
        qtyAtRaise: qty.toFixed(3),
        limit: limit.toFixed(3),
      },
    });
  }
  // Notify when an alert starts or gets worse, not on every use (AT-08).
  if (t.action === 'raise' || t.action === 'escalate') {
    const unit = material.baseUnit.symbol;
    const out = t.next === 'out';
    await notifyRoles(tx, out ? 'out_of_stock' : 'low_stock', {
      title: out ? `${material.name} is out of stock` : `${material.name} is low`,
      body: out
        ? 'Stock is zero.'
        : `${qty.toString()} ${unit} left (limit ${limit.toString()} ${unit}).`,
      link: `/stock/live?material=${material.id}`,
      entity: 'material',
      entityId: material.id,
    });
  }
};

export const ZERO = new D(0);
