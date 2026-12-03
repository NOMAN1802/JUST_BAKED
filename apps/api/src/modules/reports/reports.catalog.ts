import type { ReportCategory, ReportDefinitionDto, ReportQuery } from '@jb/contracts';
import { Prisma } from '@jb/db';
import { D, dec, type Dec } from '@jb/domain';
import type { Cell, ReportColumn } from '@jb/reports';
import { isoDate, toDate } from '../../lib/dates';
import { db } from '../../lib/prisma';
import type { AuthContext } from '../../types/express';
import { costBreakdown, costVariance } from '../costing/costing.service';
import { finishedDailySheet } from '../finished/finished.queries';
import { dailySheet } from '../stock/stock.queries';

export interface BuiltReport {
  columns: ReportColumn[];
  rows: Record<string, Cell>[];
  totals?: Record<string, Cell>;
}

interface ReportDef extends ReportDefinitionDto {
  build: (q: ReportQuery, auth: AuthContext) => Promise<BuiltReport>;
}

const dmy = (d: Date | string) =>
  (typeof d === 'string' ? d : isoDate(d)).split('-').reverse().join('/');
const s = (v: { toFixed(): string } | null | undefined, dp?: number) =>
  v === null || v === undefined
    ? null
    : dp === undefined
      ? v.toFixed()
      : dec(v.toFixed()).toFixed(dp);
const range = (q: ReportQuery) => ({ gte: toDate(q.from), lte: toDate(q.to) });
/** A numeric column read as text by raw SQL, as a decimal for `s`. */
const num = (v: string | null) => (v === null ? null : dec(v));
/** Raw SQL filters: the date range, plus an optional id column. */
const between = (col: string, q: ReportQuery) =>
  Prisma.sql`${Prisma.raw(col)} BETWEEN ${q.from}::date AND ${q.to}::date`;
const andId = (col: string, v: string | undefined) =>
  v ? Prisma.sql`AND ${Prisma.raw(col)} = ${v}::uuid` : Prisma.empty;
const sum = (rows: Record<string, Cell>[], key: string): string =>
  rows
    .reduce((a: Dec, r) => a.plus(r[key] === null || r[key] === '' ? 0 : String(r[key])), new D(0))
    .toFixed(2);

const money = (key: string, label: string): ReportColumn => ({ key, label, kind: 'money' });
const qty = (key: string, label: string): ReportColumn => ({ key, label, kind: 'qty' });
const pct = (key: string, label: string): ReportColumn => ({ key, label, kind: 'pct' });
const rate = (key: string, label: string): ReportColumn => ({ key, label, kind: 'rate' });
const text = (key: string, label: string): ReportColumn => ({ key, label });
const date = (key: string, label = 'Date'): ReportColumn => ({ key, label, kind: 'date' });

/** FR-RPT-01..07: every report, its category (for per-role access) and how to build it. */
export const REPORTS: ReportDef[] = [
  // ───────── FR-RPT-01 purchases ─────────
  {
    key: 'purchases',
    title: 'Purchases',
    description: 'Every approved purchase line by date, supplier and material, with landed cost.',
    category: 'purchase',
    build: async (q) => {
      // NFR-01: one joined query; a year is tens of thousands of lines.
      const lines = await db().$queryRaw<
        {
          day: string;
          number: string;
          supplier: string;
          material: string;
          unit: string;
          baseQty: string;
          basePrice: string;
          landed: string;
          value: string;
        }[]
      >`
        SELECT to_char(pu.date, 'YYYY-MM-DD') AS day, pu.number, su.name AS supplier,
          m.name AS material, u.symbol AS unit, pl."baseQty"::text AS "baseQty",
          pl."basePrice"::text AS "basePrice", pl."landedUnitCost"::text AS landed,
          (pl."lineValue" + pl."chargeShare")::text AS value
        FROM purchase_lines pl
        JOIN purchases pu ON pu.id = pl."purchaseId"
        JOIN suppliers su ON su.id = pu."supplierId"
        JOIN materials m ON m.id = pl."materialId"
        JOIN units u ON u.id = m."baseUnitId"
        WHERE pu.status = 'approved' AND ${between('pu.date', q)} ${andId('pu."branchId"', q.branchId)}
        ORDER BY pu.date, pu.number, pl."lineNo"`;
      const rows = lines.map((l) => ({
        date: dmy(l.day),
        number: l.number,
        supplier: l.supplier,
        material: l.material,
        qty: s(num(l.baseQty)),
        unit: l.unit,
        price: s(num(l.basePrice), 4),
        landed: s(num(l.landed), 4),
        value: dec(l.value).toFixed(2),
      }));
      return {
        columns: [
          date('date'),
          text('number', 'Purchase'),
          text('supplier', 'Supplier'),
          text('material', 'Material'),
          qty('qty', 'Quantity'),
          text('unit', 'Unit'),
          rate('price', 'Price / unit'),
          rate('landed', 'Landed / unit'),
          money('value', 'Value'),
        ],
        rows,
        totals: { date: 'Total', value: sum(rows, 'value') },
      };
    },
  },
  {
    key: 'price-variance',
    title: 'Price variance',
    description:
      'Purchase prices that differed from the last price by more than the set percent (FR-PUR-07).',
    category: 'purchase',
    build: async (q) => {
      const lines = await db().purchaseLine.findMany({
        where: {
          priceFlag: true,
          purchase: { status: { in: ['approved', 'submitted'] }, date: range(q) },
        },
        include: {
          purchase: { include: { supplier: true } },
          material: { include: { baseUnit: true } },
        },
        orderBy: { purchase: { date: 'asc' } },
      });
      return {
        columns: [
          date('date'),
          text('number', 'Purchase'),
          text('supplier', 'Supplier'),
          text('material', 'Material'),
          rate('price', 'Price / unit'),
          rate('last', 'Last price'),
          pct('diff', 'Difference'),
        ],
        rows: lines.map((l) => ({
          date: dmy(l.purchase.date),
          number: l.purchase.number,
          supplier: l.purchase.supplier.name,
          material: `${l.material.name} (${l.material.baseUnit.symbol})`,
          price: s(l.basePrice, 4),
          last: s(l.lastBasePrice, 4),
          diff:
            l.lastBasePrice && l.lastBasePrice.gt(0)
              ? dec(l.basePrice.toFixed())
                  .minus(l.lastBasePrice.toFixed())
                  .dividedBy(l.lastBasePrice.toFixed())
                  .times(100)
                  .toFixed(1)
              : null,
        })),
      };
    },
  },
  // ───────── FR-RPT-02 stock ─────────
  {
    key: 'stock-value',
    title: 'Current stock and value',
    description: 'Every material with quantity, value and open price tags (FR-STK-02).',
    category: 'stock',
    dateless: true,
    build: async () => {
      const materials = await db().material.findMany({
        include: {
          baseUnit: true,
          category: true,
          materialStocks: true,
          stockLots: { where: { qtyRemaining: { gt: 0 } } },
        },
        orderBy: { code: 'asc' },
      });
      const rows = materials
        .map((m) => {
          const q = m.materialStocks.reduce((a, x) => a.plus(x.qty.toFixed()), new D(0));
          const v = m.materialStocks.reduce((a, x) => a.plus(x.value.toFixed()), new D(0));
          return {
            active: m.active,
            row: {
              code: m.code,
              material: m.name,
              category: m.category.name,
              qty: q.toFixed(),
              unit: m.baseUnit.symbol,
              lots: m.stockLots.length,
              avg: q.gt(0) ? v.dividedBy(q).toFixed(4) : null,
              value: v.toFixed(2),
            },
          };
        })
        .filter((x) => x.active || !dec(x.row.qty).isZero())
        .map((x) => x.row);
      return {
        columns: [
          text('code', 'Code'),
          text('material', 'Material'),
          text('category', 'Category'),
          qty('qty', 'In stock'),
          text('unit', 'Unit'),
          { key: 'lots', label: 'Price tags', kind: 'int' },
          rate('avg', 'Average cost'),
          money('value', 'Value'),
        ],
        rows,
        totals: { code: 'Total', value: sum(rows, 'value') },
      };
    },
  },
  {
    key: 'stock-daily',
    title: 'Daily stock sheet',
    description:
      'Opening, purchased, used, issued to oil, returned, damaged, adjusted and closing for the last day of the range (FR-STK-06).',
    category: 'stock',
    build: async (q, auth) => {
      const sheet = await dailySheet(q.to, auth);
      const rows = sheet.map((r) => ({
        material: `${r.material.name} (${r.material.baseUnit})`,
        opening: r.opening.qty,
        purchased: r.purchased.qty,
        used: r.usedInProduction.qty,
        oil: r.issuedToOil.qty,
        returned: r.returned.qty,
        damaged: r.damaged.qty,
        adjusted: r.adjusted.qty,
        closing: r.closing.qty,
        value: r.closing.value,
      }));
      return {
        columns: [
          text('material', 'Material'),
          qty('opening', 'Opening'),
          qty('purchased', 'Purchased'),
          qty('used', 'Used'),
          qty('oil', 'To oil'),
          qty('returned', 'Returned'),
          qty('damaged', 'Damaged'),
          qty('adjusted', 'Adjusted'),
          qty('closing', 'Closing'),
          money('value', 'Closing value'),
        ],
        rows,
        totals: { material: 'Total', value: sum(rows, 'value') },
      };
    },
  },
  {
    key: 'stock-ledger',
    title: 'Stock ledger',
    description: 'Every stock movement with running balance, per material (FR-STK-03).',
    category: 'stock',
    build: async (q) => {
      const rows = await db().$queryRaw<
        {
          material: string;
          day: string;
          type: string;
          ref: string;
          lot: string | null;
          qty: string;
          cost: string;
          value: string;
          balance: string;
          balanceValue: string;
        }[]
      >`
        SELECT m.name || ' (' || u.symbol || ')' AS material, to_char(l."txnDate", 'YYYY-MM-DD') AS day,
          l."txnType" AS type, l."txnRef" AS ref, sl."lotNo" AS lot, l."qtyChange"::text AS qty,
          l."unitCost"::text AS cost, l."valueChange"::text AS value,
          l."balanceQty"::text AS balance, l."balanceValue"::text AS "balanceValue"
        FROM stock_ledger l
        JOIN materials m ON m.id = l."materialId"
        JOIN units u ON u.id = m."baseUnitId"
        LEFT JOIN stock_lots sl ON sl.id = l."lotId"
        WHERE ${between('l."txnDate"', q)} ${andId('l."branchId"', q.branchId)}
        ORDER BY m.code, l.id
        LIMIT 20000`;
      return {
        columns: [
          text('material', 'Material'),
          date('date'),
          text('type', 'Movement'),
          text('ref', 'Reference'),
          text('lot', 'Price tag'),
          qty('qty', 'Quantity'),
          rate('cost', 'Unit cost'),
          money('value', 'Value'),
          qty('balance', 'Balance'),
          money('balanceValue', 'Balance value'),
        ],
        rows: rows.map((r) => ({
          material: r.material,
          date: dmy(r.day),
          type: r.type.replace(/_/g, ' '),
          ref: r.ref,
          lot: r.lot ?? '',
          qty: s(num(r.qty)),
          cost: s(num(r.cost), 4),
          value: s(num(r.value), 2),
          balance: s(num(r.balance)),
          balanceValue: s(num(r.balanceValue), 2),
        })),
      };
    },
  },
  {
    key: 'adjustments',
    title: 'Damage and stock adjustments',
    description:
      'Approved damage and stock counts with the quantity and value posted (FR-STK-04/05).',
    category: 'stock',
    build: async (q) => {
      const lines = await db().adjustmentLine.findMany({
        where: {
          adjustment: {
            status: 'approved',
            date: range(q),
            ...(q.branchId ? { branchId: q.branchId } : {}),
          },
        },
        include: {
          adjustment: { include: { reason: true } },
          material: { include: { baseUnit: true } },
        },
        orderBy: { adjustment: { date: 'asc' } },
      });
      const rows = lines.map((l) => ({
        date: dmy(l.adjustment.date),
        number: l.adjustment.number,
        type: l.adjustment.type === 'damage' ? 'Damage' : 'Stock count',
        material: `${l.material.name} (${l.material.baseUnit.symbol})`,
        reason: l.adjustment.reason?.name ?? '',
        qty: s(l.postedQty),
        value: s(l.postedValue, 2),
      }));
      return {
        columns: [
          date('date'),
          text('number', 'Number'),
          text('type', 'Type'),
          text('material', 'Material'),
          text('reason', 'Reason'),
          qty('qty', 'Quantity posted'),
          money('value', 'Value posted'),
        ],
        rows,
        totals: { date: 'Total', value: sum(rows, 'value') },
      };
    },
  },
  {
    key: 'low-stock-history',
    title: 'Low-stock history',
    description:
      'Low and out-of-stock alerts raised in the period and when they were resolved (FR-STK-08).',
    category: 'stock',
    build: async (q) => {
      const alerts = await db().stockAlert.findMany({
        where: {
          raisedAt: { gte: toDate(q.from), lt: new Date(toDate(q.to).getTime() + 86_400_000) },
        },
        orderBy: { raisedAt: 'asc' },
      });
      const ids = alerts.map((a) => a.objectId);
      const [mats, items] = await Promise.all([
        db().material.findMany({ where: { id: { in: ids } } }),
        db().foodItem.findMany({ where: { id: { in: ids } } }),
      ]);
      return {
        columns: [
          text('what', 'Material or item'),
          text('type', 'Alert'),
          qty('qty', 'Quantity then'),
          qty('limit', 'Limit'),
          text('raised', 'Raised'),
          text('resolved', 'Resolved'),
        ],
        rows: alerts.map((a) => ({
          what: [...mats, ...items].find((x) => x.id === a.objectId)?.name ?? '?',
          type: a.type === 'out' ? 'Out of stock' : 'Low',
          qty: s(a.qtyAtRaise),
          limit: s(a.limit),
          raised: dmy(a.raisedAt),
          resolved: a.resolvedAt ? dmy(a.resolvedAt) : 'Still active',
        })),
      };
    },
  },
  // ───────── FR-RPT-03 production ─────────
  {
    key: 'production',
    title: 'Production',
    description:
      'Approved productions by item, kitchen, section and staff: planned and actual output, cost and recipe estimate (FR-RPT-03).',
    category: 'production',
    build: async (q) => {
      const rows = await db().$queryRaw<
        {
          day: string;
          number: string;
          item: string;
          kitchen: string;
          section: string;
          staff: string | null;
          planned: string;
          actual: string | null;
          estimate: string | null;
          total: string;
          unitCost: string | null;
          costStatus: string | null;
        }[]
      >`
        SELECT to_char(p.date, 'YYYY-MM-DD') AS day, p.number, fi.name AS item, k.name AS kitchen,
          sec.name AS section, us.name AS staff, p."plannedOutput"::text AS planned,
          p."actualOutput"::text AS actual, p."estimatedCost"::text AS estimate,
          p."totalCost"::text AS total, p."unitCost"::text AS "unitCost", p."costStatus" AS "costStatus"
        FROM productions p
        JOIN food_items fi ON fi.id = p."foodItemId"
        JOIN kitchens k ON k.id = p."kitchenId"
        JOIN sections sec ON sec.id = p."sectionId"
        LEFT JOIN users us ON us.id = p."createdById"
        WHERE p.status = 'approved' AND ${between('p.date', q)} ${andId('p."branchId"', q.branchId)}
          ${andId('p."kitchenId"', q.kitchenId)} ${andId('p."sectionId"', q.sectionId)}
        ORDER BY p.date, p.number`;
      const out = rows.map((p) => ({
        date: dmy(p.day),
        number: p.number,
        item: p.item,
        kitchen: p.kitchen,
        section: p.section,
        staff: p.staff ?? '',
        planned: s(num(p.planned)),
        actual: s(num(p.actual)),
        yield:
          p.actual && dec(p.planned).gt(0)
            ? dec(p.actual).dividedBy(p.planned).times(100).toFixed(1)
            : null,
        estimate: s(num(p.estimate), 2),
        total: s(num(p.total), 2),
        unitCost: s(num(p.unitCost), 4),
        cost: p.costStatus === 'provisional' ? 'Provisional' : 'Final',
      }));
      return {
        columns: [
          date('date'),
          text('number', 'Production'),
          text('item', 'Item'),
          text('kitchen', 'Kitchen'),
          text('section', 'Section'),
          text('staff', 'Entered by'),
          qty('planned', 'Planned'),
          qty('actual', 'Actual'),
          pct('yield', 'Yield'),
          money('estimate', 'Recipe estimate'),
          money('total', 'Total cost'),
          rate('unitCost', 'Unit cost'),
          text('cost', 'Cost'),
        ],
        rows: out,
        totals: { date: 'Total', estimate: sum(out, 'estimate'), total: sum(out, 'total') },
      };
    },
  },
  {
    key: 'production-usage',
    title: 'Planned vs actual ingredients',
    description:
      'Each ingredient of each approved production: planned, actual, difference and reason (FR-PRD-03).',
    category: 'production',
    build: async (q) => {
      // NFR-01: one joined query; a year is tens of thousands of lines.
      const lines = await db().$queryRaw<
        {
          day: string;
          number: string;
          item: string;
          ingredient: string;
          planned: string;
          actual: string;
          cost: string | null;
          reason: string | null;
        }[]
      >`
        SELECT to_char(p.date, 'YYYY-MM-DD') AS day, p.number, fi.name AS item,
          CASE WHEN m.id IS NOT NULL THEN m.name || ' (' || mu.symbol || ')'
               ELSE li.name || ' (' || lu.symbol || ')' END AS ingredient,
          l."plannedQty"::text AS planned, l."actualQty"::text AS actual,
          l.cost::text AS cost, l."varianceReason" AS reason
        FROM production_lines l
        JOIN productions p ON p.id = l."productionId"
        JOIN food_items fi ON fi.id = p."foodItemId"
        LEFT JOIN materials m ON m.id = l."materialId"
        LEFT JOIN units mu ON mu.id = m."baseUnitId"
        LEFT JOIN food_items li ON li.id = l."foodItemId"
        LEFT JOIN units lu ON lu.id = li."unitId"
        WHERE p.status = 'approved' AND ${between('p.date', q)}
          ${andId('p."kitchenId"', q.kitchenId)} ${andId('p."sectionId"', q.sectionId)}
        ORDER BY p.date, p.number, l."lineNo"`;
      return {
        columns: [
          date('date'),
          text('number', 'Production'),
          text('item', 'Item'),
          text('ingredient', 'Ingredient'),
          qty('planned', 'Planned'),
          qty('actual', 'Actual'),
          pct('diff', 'Difference'),
          money('cost', 'Cost'),
          text('reason', 'Reason'),
        ],
        rows: lines.map((l) => ({
          date: dmy(l.day),
          number: l.number,
          item: l.item,
          ingredient: l.ingredient,
          planned: s(num(l.planned)),
          actual: s(num(l.actual)),
          diff: dec(l.planned).gt(0)
            ? dec(l.actual).minus(l.planned).dividedBy(l.planned).times(100).toFixed(1)
            : null,
          cost: s(num(l.cost), 2),
          reason: l.reason ?? '',
        })),
      };
    },
  },
  {
    key: 'cost-variance',
    title: 'Recipe cost variance',
    description:
      'Actual cost against the recipe estimate, and actual against expected output (FR-CST-05).',
    category: 'production',
    build: async (q) => {
      const rows = await costVariance({ from: q.from, to: q.to });
      return {
        columns: [
          date('date'),
          text('number', 'Production'),
          text('item', 'Item'),
          money('estimate', 'Recipe estimate'),
          money('actual', 'Actual cost'),
          money('diff', 'Difference'),
          pct('pct', 'Difference %'),
          qty('planned', 'Planned output'),
          qty('output', 'Actual output'),
        ],
        rows: rows.map((r) => ({
          date: dmy(r.production.date),
          number: r.production.number,
          item: r.foodItem.name,
          estimate: r.estimatedCost,
          actual: r.totalCost,
          diff: r.costVariance,
          pct: r.costVariancePct,
          planned: r.plannedOutput,
          output: r.actualOutput,
        })),
      };
    },
  },
  // ───────── FR-RPT-04 oil ─────────
  {
    key: 'oil-batches',
    title: 'Oil batches',
    description:
      'Oil issued, topped up, carried, returned and discarded, and the cost shared to productions (FR-RPT-04).',
    category: 'production',
    build: async (q) => {
      const batches = await db().oilBatch.findMany({
        where: {
          date: range(q),
          status: { in: ['open', 'closing', 'closed'] },
          ...(q.kitchenId ? { kitchenId: q.kitchenId } : {}),
        },
        include: {
          material: { include: { baseUnit: true } },
          issues: { where: { status: 'posted' } },
          links: { include: { production: true } },
        },
        orderBy: { date: 'asc' },
      });
      const out = batches.map((b) => {
        const kind = (k: string) =>
          b.issues
            .filter((i) => i.kind === k)
            .reduce((a, i) => a.plus(i.qty.toFixed()), new D(0))
            .toFixed();
        const left = b.remainingQty?.toFixed() ?? null;
        return {
          number: b.number,
          date: dmy(b.date),
          oil: `${b.material.name} (${b.material.baseUnit.symbol})`,
          status: b.status,
          issued: kind('open'),
          topUp: kind('top_up'),
          carriedIn: kind('carry_in'),
          cost: b.issuedCost.toFixed(2),
          carried: b.remainingAction === 'carry_forward' ? left : null,
          returned: b.remainingAction === 'return_to_stock' ? left : null,
          discarded: b.remainingAction === 'discard' ? left : null,
          net: s(b.netCost, 2),
          productions: b.links
            .map(
              (l) =>
                `${l.production.number}${l.allocatedCost ? ` ${l.allocatedCost.toFixed(2)}` : ''}`,
            )
            .join(', '),
        };
      });
      return {
        columns: [
          text('number', 'Batch'),
          date('date', 'Opened'),
          text('oil', 'Oil'),
          text('status', 'Status'),
          qty('issued', 'Issued'),
          qty('topUp', 'Topped up'),
          qty('carriedIn', 'Carried in'),
          money('cost', 'Cost issued'),
          qty('carried', 'Carried out'),
          qty('returned', 'Returned'),
          qty('discarded', 'Discarded'),
          money('net', 'Shared out'),
          text('productions', 'Productions (share)'),
        ],
        rows: out,
        totals: { number: 'Total', cost: sum(out, 'cost'), net: sum(out, 'net') },
      };
    },
  },
  // ───────── FR-RPT-05 finished food ─────────
  {
    key: 'finished-daily',
    title: 'Daily finished-food sheet',
    description:
      'Opening, produced, sold, used, converted, staff meal, wasted and closing for the last day of the range (FR-FGS-04).',
    category: 'production',
    build: async (q, auth) => {
      const sheet = await finishedDailySheet(q.to, auth);
      const rows = sheet.map((r) => ({
        item: `${r.item.name} (${r.item.unit})`,
        opening: r.opening.qty,
        produced: r.produced.qty,
        sold: r.sold.qty,
        used: r.usedAsIngredient.qty,
        converted: r.converted.qty,
        meal: r.staffMeal.qty,
        wasted: r.wasted.qty,
        closing: r.closing.qty,
        value: r.closing.value,
      }));
      return {
        columns: [
          text('item', 'Item'),
          qty('opening', 'Opening'),
          qty('produced', 'Produced'),
          qty('sold', 'Sold'),
          qty('used', 'Used'),
          qty('converted', 'Converted'),
          qty('meal', 'Staff meal'),
          qty('wasted', 'Wasted'),
          qty('closing', 'Closing'),
          money('value', 'Closing value'),
        ],
        rows,
        totals: { item: 'Total', value: sum(rows, 'value') },
      };
    },
  },
  {
    key: 'leftovers',
    title: 'Leftovers and waste',
    description:
      'Leftovers by action with their cost; waste and staff meals are reported apart from sales cost (BR-11).',
    category: 'production',
    build: async (q) => {
      const rows = await db().leftover.findMany({
        where: {
          date: range(q),
          status: { in: ['saved', 'approved'] },
          ...(q.kitchenId ? { kitchenId: q.kitchenId } : {}),
          ...(q.sectionId ? { foodItem: { sectionId: q.sectionId } } : {}),
        },
        include: { foodItem: { include: { unit: true } }, action: true, kitchen: true },
        orderBy: [{ date: 'asc' }, { number: 'asc' }],
      });
      const out = rows.map((l) => ({
        date: dmy(l.date),
        number: l.number,
        kitchen: l.kitchen.name,
        item: l.foodItem.name,
        qty: s(l.qty),
        unit: l.foodItem.unit.symbol,
        action: l.action.name,
        cost: l.cost.toFixed(2),
      }));
      return {
        columns: [
          date('date'),
          text('number', 'Number'),
          text('kitchen', 'Kitchen'),
          text('item', 'Item'),
          qty('qty', 'Quantity'),
          text('unit', 'Unit'),
          text('action', 'Action'),
          money('cost', 'Cost'),
        ],
        rows: out,
        totals: { date: 'Total', cost: sum(out, 'cost') },
      };
    },
  },
  // ───────── FR-RPT-06 costing, FR-RPT-07 sales and margin ─────────
  {
    key: 'cost-breakdown',
    title: 'Cost breakdown',
    description:
      'Purchase price to unit cost, per item or another grouping, with waste (FR-RPT-06, FR-CST-04).',
    category: 'costing',
    grouped: true,
    build: async (q) => {
      const b = await costBreakdown({
        from: q.from,
        to: q.to,
        groupBy: q.groupBy ?? 'item',
        kitchenId: q.kitchenId,
        sectionId: q.sectionId,
      });
      const cols: ReportColumn[] = [
        text('label', 'Group'),
        { key: 'productions', label: 'Productions', kind: 'int' },
        qty('output', 'Output'),
        money('purchasePrice', 'Purchase price'),
        money('purchaseCharges', 'Charges'),
        money('materialCost', 'Materials'),
        money('preparedItemCost', 'Prepared items'),
        money('oilCost', 'Oil share'),
        money('extraCost', 'Extra costs'),
        money('totalCost', 'Total cost'),
        rate('unitCost', 'Unit cost'),
        money('wasteCost', 'Waste'),
      ];
      const pick = (r: object) =>
        Object.fromEntries(
          cols.map((c) => [c.key, ((r as Record<string, unknown>)[c.key] ?? null) as Cell]),
        );
      return {
        columns: cols,
        rows: b.rows.map(pick),
        totals: { ...pick(b.totals), label: 'Total' },
      };
    },
  },
  {
    key: 'sales-margin',
    title: 'Sales and margin',
    description:
      'Net sales, cost of goods sold and gross margin per item, section, kitchen, day or month (FR-RPT-07).',
    category: 'sales',
    grouped: true,
    build: async (q) => {
      const b = await costBreakdown({
        from: q.from,
        to: q.to,
        groupBy: q.groupBy ?? 'item',
        kitchenId: q.kitchenId,
        sectionId: q.sectionId,
      });
      return {
        columns: [
          text('label', 'Group'),
          money('sales', 'Net sales'),
          money('cogs', 'Cost of goods sold'),
          money('margin', 'Gross margin'),
          pct('pct', 'Margin %'),
        ],
        rows: b.rows
          .filter((r) => r.sales !== null)
          .map((r) => ({
            label: r.label,
            sales: r.sales,
            cogs: r.cogs,
            margin: r.margin,
            pct: r.marginPct,
          })),
        totals: {
          label: 'Total',
          sales: b.totals.sales,
          cogs: b.totals.cogs,
          margin: b.totals.margin,
          pct: b.totals.marginPct,
        },
      };
    },
  },
];

/**
 * SRS 4.12 "Reports": the Admin sees all; the Manager sees stock and production; the Store keeper
 * sees stock; Kitchen staff see none (AT-12). Custom roles see a category when they hold its module.
 */
export const canSeeCategory = (auth: AuthContext, category: ReportCategory): boolean => {
  if (auth.isAdmin) return true;
  if (!auth.permissions.has('reports:view')) return false;
  switch (auth.roleCode) {
    case 'manager':
      return category === 'stock' || category === 'production';
    case 'store_keeper':
      return category === 'stock';
    case 'kitchen_staff':
      return false;
    default: {
      const needs = {
        purchase: 'purchases:view',
        stock: 'stockAdjustments:view',
        production: 'production:view',
        costing: 'dashboard:view',
        sales: 'salesImport:view',
      } as const;
      return auth.permissions.has(needs[category]);
    }
  }
};
