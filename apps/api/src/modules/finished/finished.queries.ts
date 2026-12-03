import {
  finishedStockQuerySchema,
  type FinishedDailySheetRow,
  type FinishedLotDto,
  type FinishedStockQuery,
  type FinishedStockRow,
  type LedgerRowDto,
} from '@jb/contracts';
import { dec } from '@jb/domain';
import { isoDate, toDate } from '../../lib/dates';
import { pageMeta } from '../../lib/http';
import { resolveStore } from '../../lib/org';
import { db } from '../../lib/prisma';
import type { AuthContext } from '../../types/express';
import { AppError } from '../../utils/AppError';
import { foodItemRef } from '../recipes/recipes.service';

/** FR-FGS-01: finished stock per food item, with value and alert state. */
export const finishedStock = async (raw: FinishedStockQuery, auth: AuthContext) => {
  const q = finishedStockQuerySchema.parse(raw);
  const store = await resolveStore(db(), auth);
  const [items, stocks, alerts, lotCounts] = await Promise.all([
    db().foodItem.findMany({
      where: {
        ...(q.sectionId ? { sectionId: q.sectionId } : {}),
        ...(q.search
          ? {
              OR: [
                { code: { contains: q.search, mode: 'insensitive' } },
                { name: { contains: q.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { section: true, unit: true },
      orderBy: { code: 'asc' },
    }),
    db().finishedStock.findMany({ where: { storeId: store.id } }),
    db().stockAlert.findMany({
      where: { objectType: 'food_item', storeId: store.id, status: 'active' },
    }),
    db().finishedLot.groupBy({
      by: ['foodItemId'],
      where: { storeId: store.id, qtyRemaining: { gt: 0 } },
      _count: true,
    }),
  ]);
  let rows: FinishedStockRow[] = items
    .map((i) => {
      const st = stocks.find((x) => x.foodItemId === i.id);
      const qty = st ? dec(st.qty.toFixed()) : dec(0);
      const value = st ? dec(st.value.toFixed()) : dec(0);
      return {
        active: i.active,
        row: {
          item: { ...foodItemRef(i), lowStockLimit: i.lowStockLimit?.toFixed() ?? null },
          qty: qty.toFixed(),
          value: value.toDecimalPlaces(2).toFixed(2),
          avgCost: qty.gt(0) ? value.dividedBy(qty).toDecimalPlaces(4).toFixed() : null,
          openLots: lotCounts.find((c) => c.foodItemId === i.id)?._count ?? 0,
          alert:
            (alerts.find((a) => a.objectId === i.id)?.type as 'low' | 'out' | undefined) ?? null,
        },
      };
    })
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

export const finishedLots = async (
  foodItemId: string,
  includeEmpty: boolean,
  auth: AuthContext,
): Promise<FinishedLotDto[]> => {
  const store = await resolveStore(db(), auth);
  const lots = await db().finishedLot.findMany({
    where: { foodItemId, storeId: store.id, ...(includeEmpty ? {} : { qtyRemaining: { gt: 0 } }) },
    include: { production: { select: { id: true, number: true } } },
    orderBy: [{ producedDate: 'asc' }, { createdAt: 'asc' }],
  });
  return lots.map((l) => ({
    id: l.id,
    lotNo: l.lotNo,
    source: l.source,
    production: l.production,
    producedDate: isoDate(l.producedDate),
    qtyIn: l.qtyIn.toFixed(),
    qtyRemaining: l.qtyRemaining.toFixed(),
    unitCost: l.unitCost.toFixed(),
    value: dec(l.qtyRemaining.toFixed()).times(l.unitCost.toFixed()).toDecimalPlaces(2).toFixed(2),
  }));
};

export const finishedLedger = async (
  foodItemId: string,
  page: number,
  limit: number,
  auth: AuthContext,
) => {
  const store = await resolveStore(db(), auth);
  const where = { foodItemId, storeId: store.id };
  const [rows, total] = await Promise.all([
    db().finishedLedger.findMany({
      where,
      include: { lot: true },
      orderBy: { id: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db().finishedLedger.count({ where }),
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

/** FR-FGS-04: opening, movements by kind and closing for every food item on one day. */
export const finishedDailySheet = async (
  date: string,
  auth: AuthContext,
): Promise<FinishedDailySheetRow[]> => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw AppError.badRequest('Use a date like 2026-12-01', 'BAD_DATE');
  const store = await resolveStore(db(), auth);
  const d = toDate(date);
  // Opening and closing come from current stock (exact, kept under the row lock) less what is
  // dated on or after the day, so only recent ledger rows are read (NFR-01/02) and back-dated
  // entries still count on their own date (BR-15).
  const rows = await db().$queryRaw<Record<string, string>[]>`
    WITH mv AS (
      SELECT l."foodItemId" AS id,
        SUM(l."qtyChange") AS from_q, SUM(l."valueChange") AS from_v,
        COALESCE(SUM(l."qtyChange") FILTER (WHERE l."txnDate" > ${d}), 0) AS after_q,
        COALESCE(SUM(l."valueChange") FILTER (WHERE l."txnDate" > ${d}), 0) AS after_v,
        COALESCE(SUM(l."qtyChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" IN ('production', 'cost_adjustment') OR (l."txnType" = 'conversion' AND l."qtyChange" > 0))), 0) AS prd_q,
        COALESCE(SUM(l."valueChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" IN ('production', 'cost_adjustment') OR (l."txnType" = 'conversion' AND l."qtyChange" > 0))), 0) AS prd_v,
        COALESCE(SUM(l."qtyChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'sale')), 0) AS sal_q,
        COALESCE(SUM(l."valueChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'sale')), 0) AS sal_v,
        COALESCE(SUM(l."qtyChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'production_use')), 0) AS use_q,
        COALESCE(SUM(l."valueChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'production_use')), 0) AS use_v,
        COALESCE(SUM(l."qtyChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'conversion' AND l."qtyChange" < 0)), 0) AS cnv_q,
        COALESCE(SUM(l."valueChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'conversion' AND l."qtyChange" < 0)), 0) AS cnv_v,
        COALESCE(SUM(l."qtyChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'staff_meal')), 0) AS stf_q,
        COALESCE(SUM(l."valueChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'staff_meal')), 0) AS stf_v,
        COALESCE(SUM(l."qtyChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'waste')), 0) AS wst_q,
        COALESCE(SUM(l."valueChange") FILTER (WHERE l."txnDate" = ${d} AND (l."txnType" = 'waste')), 0) AS wst_v
      FROM finished_ledger l
      WHERE l."storeId" = ${store.id}::uuid AND l."txnDate" >= ${d}
      GROUP BY 1)
    SELECT x.id, x.code, x.name, u.symbol,
      (COALESCE(st.qty, 0) - COALESCE(mv.from_q, 0))::text AS open_q,
      (COALESCE(st.value, 0) - COALESCE(mv.from_v, 0))::text AS open_v,
      COALESCE(mv.prd_q, 0)::text AS prd_q, COALESCE(mv.prd_v, 0)::text AS prd_v,
      COALESCE(mv.sal_q, 0)::text AS sal_q, COALESCE(mv.sal_v, 0)::text AS sal_v,
      COALESCE(mv.use_q, 0)::text AS use_q, COALESCE(mv.use_v, 0)::text AS use_v,
      COALESCE(mv.cnv_q, 0)::text AS cnv_q, COALESCE(mv.cnv_v, 0)::text AS cnv_v,
      COALESCE(mv.stf_q, 0)::text AS stf_q, COALESCE(mv.stf_v, 0)::text AS stf_v,
      COALESCE(mv.wst_q, 0)::text AS wst_q, COALESCE(mv.wst_v, 0)::text AS wst_v,
      (COALESCE(st.qty, 0) - COALESCE(mv.after_q, 0))::text AS close_q,
      (COALESCE(st.value, 0) - COALESCE(mv.after_v, 0))::text AS close_v
    FROM food_items x
    JOIN units u ON u.id = x."unitId"
    LEFT JOIN finished_stocks st ON st."foodItemId" = x.id AND st."storeId" = ${store.id}::uuid
    LEFT JOIN mv ON mv.id = x.id
    WHERE x.active OR EXISTS (
      SELECT 1 FROM finished_ledger h
      WHERE h."foodItemId" = x.id AND h."storeId" = ${store.id}::uuid AND h."txnDate" <= ${d})
    ORDER BY x.code`;
  const pair = (q: string, v: string, negate = false) => ({
    qty: (negate ? dec(q).negated() : dec(q)).toFixed(),
    value: (negate ? dec(v).negated() : dec(v)).toDecimalPlaces(2).toFixed(2),
  });
  return rows.map((r) => ({
    item: { id: r.id!, code: r.code!, name: r.name!, unit: r.symbol! },
    opening: pair(r.open_q!, r.open_v!),
    produced: pair(r.prd_q!, r.prd_v!),
    sold: pair(r.sal_q!, r.sal_v!, true),
    usedAsIngredient: pair(r.use_q!, r.use_v!, true),
    converted: pair(r.cnv_q!, r.cnv_v!, true),
    staffMeal: pair(r.stf_q!, r.stf_v!, true),
    wasted: pair(r.wst_q!, r.wst_v!, true),
    closing: pair(r.close_q!, r.close_v!),
  }));
};
