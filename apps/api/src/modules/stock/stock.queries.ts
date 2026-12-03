import {
  liveStockQuerySchema,
  type DailySheetRow,
  type LedgerRowDto,
  type LiveStockQuery,
  type LiveStockRow,
  type LotDto,
  type StockAlertDto,
} from '@jb/contracts';
import { dec } from '@jb/domain';
import { isoDate, toDate } from '../../lib/dates';
import { pageMeta } from '../../lib/http';
import { resolveStore } from '../../lib/org';
import { db } from '../../lib/prisma';
import type { AuthContext } from '../../types/express';
import { AppError } from '../../utils/AppError';

/** FR-STK-02: live stock per material with value and alert state. */
export const liveStock = async (raw: LiveStockQuery, auth: AuthContext) => {
  const q = liveStockQuerySchema.parse(raw);
  const store = await resolveStore(db(), auth);
  const [materials, stocks, alerts, lotCounts] = await Promise.all([
    db().material.findMany({
      where: {
        ...(q.categoryId ? { categoryId: q.categoryId } : {}),
        ...(q.search
          ? {
              OR: [
                { code: { contains: q.search, mode: 'insensitive' } },
                { name: { contains: q.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { category: true, baseUnit: true },
      orderBy: { code: 'asc' },
    }),
    db().materialStock.findMany({ where: { storeId: store.id } }),
    db().stockAlert.findMany({
      where: { objectType: 'material', storeId: store.id, status: 'active' },
    }),
    db().stockLot.groupBy({
      by: ['materialId'],
      where: { storeId: store.id, qtyRemaining: { gt: 0 } },
      _count: true,
    }),
  ]);
  let rows: LiveStockRow[] = materials
    .map((m) => {
      const s = stocks.find((x) => x.materialId === m.id);
      const qty = s ? dec(s.qty.toFixed()) : dec(0);
      const value = s ? dec(s.value.toFixed()) : dec(0);
      return {
        active: m.active,
        row: {
          material: {
            id: m.id,
            code: m.code,
            name: m.name,
            category: m.category.name,
            baseUnit: m.baseUnit.symbol,
            lowStockLimit: m.lowStockLimit.toFixed(),
            isReusable: m.isReusable,
          },
          qty: qty.toFixed(),
          value: value.toDecimalPlaces(2).toFixed(2),
          avgCost: qty.gt(0) ? value.dividedBy(qty).toDecimalPlaces(4).toFixed() : null,
          openLots: lotCounts.find((c) => c.materialId === m.id)?._count ?? 0,
          alert:
            (alerts.find((a) => a.objectId === m.id)?.type as 'low' | 'out' | undefined) ?? null,
        },
      };
    })
    // Switched-off materials still show while they hold stock.
    .filter((x) => x.active || !dec(x.row.qty).isZero())
    .map((x) => x.row);
  if (q.alert)
    rows = rows.filter((r) => (q.alert === 'any' ? r.alert !== null : r.alert === q.alert));
  const totalValue = rows.reduce((a, r) => a.plus(r.value), dec(0));
  return {
    data: rows.slice((q.page - 1) * q.limit, q.page * q.limit),
    meta: pageMeta(q.page, q.limit, rows.length),
    totalValue: totalValue.toFixed(2),
  };
};

export const materialLots = async (
  materialId: string,
  includeEmpty: boolean,
  auth: AuthContext,
): Promise<LotDto[]> => {
  const store = await resolveStore(db(), auth);
  const lots = await db().stockLot.findMany({
    where: { materialId, storeId: store.id, ...(includeEmpty ? {} : { qtyRemaining: { gt: 0 } }) },
    orderBy: [{ receivedDate: 'asc' }, { createdAt: 'asc' }],
  });
  const suppliers = await db().supplier.findMany({
    where: { id: { in: lots.map((l) => l.supplierId).filter((x): x is string => !!x) } },
  });
  return lots.map((l) => ({
    id: l.id,
    lotNo: l.lotNo,
    source: l.source,
    sourceId: l.sourceId,
    supplier: suppliers.find((s) => s.id === l.supplierId)?.name ?? null,
    receivedDate: isoDate(l.receivedDate),
    qtyIn: l.qtyIn.toFixed(),
    qtyRemaining: l.qtyRemaining.toFixed(),
    unitCost: l.unitCost.toFixed(),
    value: dec(l.qtyRemaining.toFixed()).times(l.unitCost.toFixed()).toDecimalPlaces(2).toFixed(2),
  }));
};

export const materialLedger = async (
  materialId: string,
  page: number,
  limit: number,
  auth: AuthContext,
) => {
  const store = await resolveStore(db(), auth);
  const where = { materialId, storeId: store.id };
  const [rows, total] = await Promise.all([
    db().stockLedger.findMany({
      where,
      include: { lot: true },
      orderBy: { id: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db().stockLedger.count({ where }),
  ]);
  const data: LedgerRowDto[] = rows.map((r) => ({
    id: r.id.toString(),
    txnDate: isoDate(r.txnDate),
    txnType: r.txnType,
    txnId: r.txnId,
    txnRef: r.txnRef,
    lotNo: r.lot?.lotNo ?? null,
    qtyChange: r.qtyChange.toFixed(),
    unitCost: r.unitCost.toFixed(),
    valueChange: r.valueChange.toFixed(2),
    balanceQty: r.balanceQty.toFixed(),
    balanceValue: r.balanceValue.toFixed(2),
    createdAt: r.createdAt.toISOString(),
  }));
  return { data, meta: pageMeta(page, limit, total) };
};

/** FR-STK-06: opening, movements by kind and closing for every material on one day. */
export const dailySheet = async (date: string, auth: AuthContext): Promise<DailySheetRow[]> => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw AppError.badRequest('Use a date like 2026-12-01', 'BAD_DATE');
  const store = await resolveStore(db(), auth);
  const d = toDate(date);
  // Opening and closing come from current stock (exact, kept under the row lock) less what is
  // dated on or after the day, so only recent ledger rows are read (NFR-01/02) and back-dated
  // entries still count on their own date (BR-15).
  const rows = await db().$queryRaw<Record<string, string>[]>`
    WITH mv AS (
      SELECT l."materialId" AS id,
        SUM(l."qtyChange") AS from_q, SUM(l."valueChange") AS from_v,
        COALESCE(SUM(l."qtyChange") FILTER (WHERE l."txnDate" > ${d}), 0) AS after_q,
        COALESCE(SUM(l."valueChange") FILTER (WHERE l."txnDate" > ${d}), 0) AS after_v,
        COALESCE(SUM(l."qtyChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" IN ('purchase', 'reversal'))), 0) AS pur_q,
        COALESCE(SUM(l."valueChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" IN ('purchase', 'reversal'))), 0) AS pur_v,
        COALESCE(SUM(l."qtyChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'production_use')), 0) AS prd_q,
        COALESCE(SUM(l."valueChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'production_use')), 0) AS prd_v,
        COALESCE(SUM(l."qtyChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'oil_batch_issue')), 0) AS oil_q,
        COALESCE(SUM(l."valueChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'oil_batch_issue')), 0) AS oil_v,
        COALESCE(SUM(l."qtyChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'return')), 0) AS ret_q,
        COALESCE(SUM(l."valueChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'return')), 0) AS ret_v,
        COALESCE(SUM(l."qtyChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'damage')), 0) AS dmg_q,
        COALESCE(SUM(l."valueChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'damage')), 0) AS dmg_v,
        COALESCE(SUM(l."qtyChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" IN ('adjustment', 'opening'))), 0) AS adj_q,
        COALESCE(SUM(l."valueChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" IN ('adjustment', 'opening'))), 0) AS adj_v
      FROM stock_ledger l
      WHERE l."storeId" = ${store.id}::uuid AND l."txnDate" >= ${d}
      GROUP BY 1)
    SELECT x.id, x.code, x.name, u.symbol,
      (COALESCE(st.qty, 0) - COALESCE(mv.from_q, 0))::text AS open_q,
      (COALESCE(st.value, 0) - COALESCE(mv.from_v, 0))::text AS open_v,
      COALESCE(mv.pur_q, 0)::text AS pur_q, COALESCE(mv.pur_v, 0)::text AS pur_v,
      COALESCE(mv.prd_q, 0)::text AS prd_q, COALESCE(mv.prd_v, 0)::text AS prd_v,
      COALESCE(mv.oil_q, 0)::text AS oil_q, COALESCE(mv.oil_v, 0)::text AS oil_v,
      COALESCE(mv.ret_q, 0)::text AS ret_q, COALESCE(mv.ret_v, 0)::text AS ret_v,
      COALESCE(mv.dmg_q, 0)::text AS dmg_q, COALESCE(mv.dmg_v, 0)::text AS dmg_v,
      COALESCE(mv.adj_q, 0)::text AS adj_q, COALESCE(mv.adj_v, 0)::text AS adj_v,
      (COALESCE(st.qty, 0) - COALESCE(mv.after_q, 0))::text AS close_q,
      (COALESCE(st.value, 0) - COALESCE(mv.after_v, 0))::text AS close_v
    FROM materials x
    JOIN units u ON u.id = x."baseUnitId"
    LEFT JOIN material_stocks st ON st."materialId" = x.id AND st."storeId" = ${store.id}::uuid
    LEFT JOIN mv ON mv.id = x.id
    WHERE x.active OR EXISTS (
      SELECT 1 FROM stock_ledger h
      WHERE h."materialId" = x.id AND h."storeId" = ${store.id}::uuid AND h."txnDate" <= ${d})
    ORDER BY x.code`;
  const pair = (q: string, v: string, negate = false) => ({
    qty: (negate ? dec(q).negated() : dec(q)).toFixed(),
    value: (negate ? dec(v).negated() : dec(v)).toDecimalPlaces(2).toFixed(2),
  });
  return rows.map((r) => ({
    material: { id: r.id!, code: r.code!, name: r.name!, baseUnit: r.symbol! },
    opening: pair(r.open_q!, r.open_v!),
    purchased: pair(r.pur_q!, r.pur_v!),
    usedInProduction: pair(r.prd_q!, r.prd_v!, true),
    issuedToOil: pair(r.oil_q!, r.oil_v!, true),
    returned: pair(r.ret_q!, r.ret_v!),
    damaged: pair(r.dmg_q!, r.dmg_v!, true),
    adjusted: pair(r.adj_q!, r.adj_v!),
    closing: pair(r.close_q!, r.close_v!),
  }));
};

export const activeAlerts = async (auth: AuthContext): Promise<StockAlertDto[]> => {
  const store = await resolveStore(db(), auth);
  const alerts = await db().stockAlert.findMany({
    where: { storeId: store.id, status: 'active' },
    orderBy: [{ type: 'desc' }, { raisedAt: 'desc' }],
  });
  const materials = await db().material.findMany({
    where: { id: { in: alerts.filter((a) => a.objectType === 'material').map((a) => a.objectId) } },
    include: { baseUnit: true },
  });
  const stocks = await db().materialStock.findMany({
    where: { storeId: store.id, materialId: { in: materials.map((m) => m.id) } },
  });
  const items = await db().foodItem.findMany({
    where: {
      id: { in: alerts.filter((a) => a.objectType === 'food_item').map((a) => a.objectId) },
    },
    include: { unit: true },
  });
  const itemStocks = await db().finishedStock.findMany({
    where: { storeId: store.id, foodItemId: { in: items.map((i) => i.id) } },
  });
  return alerts.flatMap((a): StockAlertDto[] => {
    if (a.objectType === 'food_item') {
      const i = items.find((x) => x.id === a.objectId);
      if (!i) return [];
      return [
        {
          id: a.id,
          objectType: 'food_item' as const,
          object: { id: i.id, code: i.code, name: i.name, unit: i.unit.symbol },
          type: a.type as 'low' | 'out',
          qty: itemStocks.find((x) => x.foodItemId === i.id)?.qty.toFixed() ?? '0',
          limit: a.limit.toFixed(),
          raisedAt: a.raisedAt.toISOString(),
        },
      ];
    }
    const m = materials.find((x) => x.id === a.objectId);
    if (!m) return [];
    return [
      {
        id: a.id,
        objectType: 'material' as const,
        object: { id: m.id, code: m.code, name: m.name, unit: m.baseUnit.symbol },
        type: a.type as 'low' | 'out',
        qty: stocks.find((s) => s.materialId === m.id)?.qty.toFixed() ?? '0',
        limit: a.limit.toFixed(),
        raisedAt: a.raisedAt.toISOString(),
      },
    ];
  });
};
