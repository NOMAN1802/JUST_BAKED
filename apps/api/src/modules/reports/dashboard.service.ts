import {
  dashboardQuerySchema,
  type DashboardCards,
  type DashboardDto,
  type DashboardQuery,
} from '@jb/contracts';
import { D, dec, margin, type Dec } from '@jb/domain';
import { daysAgo, isoDate, todayDhaka, toDate } from '../../lib/dates';
import { db } from '../../lib/prisma';
import { getSetting } from '../../lib/settings';
import type { AuthContext } from '../../types/express';
import { costBreakdown } from '../costing/costing.service';
import { activeAlerts } from '../stock/stock.queries';

const m2 = (v: Dec) => v.toFixed(2);
const add = (
  map: Map<string, Dec>,
  key: string,
  v: { toFixed(): string } | Dec | string | null | undefined,
) => {
  if (v === null || v === undefined) return;
  map.set(key, (map.get(key) ?? new D(0)).plus(typeof v === 'string' ? v : v.toFixed()));
};
const ranked = (map: Map<string, Dec>) =>
  [...map.entries()]
    .map(([label, v]) => ({ label, value: m2(v) }))
    .sort((a, b) => Number(b.value) - Number(a.value));

/** FR-DSH-02: the number cards for a date range, with the same filters as the dashboard. */
const cards = async (
  q: DashboardQuery,
  from: string,
  to: string,
): Promise<DashboardCards & { cogs: Dec }> => {
  const date = { gte: toDate(from), lte: toDate(to) };
  const branch = q.branchId ? { branchId: q.branchId } : {};
  const [purchases, productions, sales, waste] = await Promise.all([
    db().purchase.aggregate({
      where: { status: 'approved', date, ...branch },
      _sum: { total: true },
    }),
    db().production.aggregate({
      where: {
        status: 'approved',
        date,
        ...branch,
        ...(q.kitchenId ? { kitchenId: q.kitchenId } : {}),
        ...(q.sectionId ? { sectionId: q.sectionId } : {}),
      },
      _sum: { totalCost: true },
    }),
    db().salesLine.aggregate({
      where: {
        status: 'posted',
        saleDate: date,
        ...branch,
        ...(q.kitchenId ? { kitchenId: q.kitchenId } : {}),
        ...(q.sectionId ? { foodItem: { sectionId: q.sectionId } } : {}),
      },
      _sum: { netAmount: true, cogs: true },
      _count: true,
    }),
    db().leftover.aggregate({
      where: {
        effect: 'waste',
        postedAt: { not: null },
        date,
        ...(q.kitchenId ? { kitchenId: q.kitchenId } : {}),
        ...(q.sectionId ? { foodItem: { sectionId: q.sectionId } } : {}),
      },
      _sum: { cost: true },
    }),
  ]);
  const salesTotal = dec(sales._sum.netAmount?.toFixed() ?? 0);
  const cogs = dec(sales._sum.cogs?.toFixed() ?? 0);
  const mg = sales._count ? margin(salesTotal, cogs) : null;
  return {
    purchase: m2(dec(purchases._sum.total?.toFixed() ?? 0)),
    productionCost: m2(dec(productions._sum.totalCost?.toFixed() ?? 0)),
    sales: m2(salesTotal),
    grossMargin: mg ? m2(mg.grossMargin) : null,
    marginPct: mg?.marginPct ? mg.marginPct.toDecimalPlaces(1).toFixed() : null,
    wasteCost: m2(dec(waste._sum.cost?.toFixed() ?? 0)),
    cogs,
  };
};

/** FR-DSH-01..04: the Admin dashboard for a period, filtered by branch, kitchen and section. */
export const dashboard = async (raw: DashboardQuery, auth: AuthContext): Promise<DashboardDto> => {
  const q = dashboardQuerySchema.parse(raw);
  const date = { gte: toDate(q.from), lte: toDate(q.to) };
  const branch = q.branchId ? { branchId: q.branchId } : {};
  const kitchen = q.kitchenId ? { kitchenId: q.kitchenId } : {};
  const today = todayDhaka();

  const [period, todayCards, matValue, finValue, lines, productions, sales, leftovers, breakdown] =
    await Promise.all([
      cards(q, q.from, q.to),
      cards(q, today, today),
      db().materialStock.aggregate({ _sum: { value: true } }),
      db().finishedStock.aggregate({ _sum: { value: true } }),
      db().purchaseLine.findMany({
        where: { purchase: { status: 'approved', date, ...branch } },
        include: {
          purchase: { include: { supplier: true } },
          material: { include: { category: true } },
        },
      }),
      db().production.findMany({
        where: {
          status: 'approved',
          date,
          ...branch,
          ...kitchen,
          ...(q.sectionId ? { sectionId: q.sectionId } : {}),
        },
        include: { section: true },
      }),
      db().salesLine.findMany({
        where: {
          status: 'posted',
          saleDate: date,
          ...branch,
          ...kitchen,
          ...(q.sectionId ? { foodItem: { sectionId: q.sectionId } } : {}),
        },
        select: { saleDate: true, netAmount: true, cogs: true },
      }),
      db().leftover.findMany({
        where: {
          effect: { in: ['waste', 'staff_meal'] },
          postedAt: { not: null },
          date,
          ...kitchen,
          ...(q.sectionId ? { foodItem: { sectionId: q.sectionId } } : {}),
        },
        select: { date: true, effect: true, cost: true },
      }),
      costBreakdown({
        from: q.from,
        to: q.to,
        groupBy: 'item',
        kitchenId: q.kitchenId,
        sectionId: q.sectionId,
      }),
    ]);

  // Daily series (FR-DSH-03): every day of the period, so gaps show as zero.
  const days: string[] = [];
  for (
    let d = toDate(q.from);
    d <= toDate(q.to) && days.length < 400;
    d = new Date(d.getTime() + 86_400_000)
  )
    days.push(isoDate(d));
  const salesBy = new Map<string, Dec>();
  const cogsBy = new Map<string, Dec>();
  const costBy = new Map<string, Dec>();
  const wasteBy = new Map<string, Dec>();
  const mealBy = new Map<string, Dec>();
  for (const s of sales) {
    add(salesBy, isoDate(s.saleDate), s.netAmount);
    add(cogsBy, isoDate(s.saleDate), s.cogs);
  }
  for (const p of productions) add(costBy, isoDate(p.date), p.totalCost);
  for (const l of leftovers) add(l.effect === 'waste' ? wasteBy : mealBy, isoDate(l.date), l.cost);
  const zero = new D(0);

  const byCategory = new Map<string, Dec>();
  const bySupplier = new Map<string, Dec>();
  for (const l of lines) {
    const v = dec(l.lineValue.toFixed()).plus(l.chargeShare.toFixed());
    add(byCategory, l.material.category.name, v);
    add(bySupplier, l.purchase.supplier.name, v);
  }
  const bySection = new Map<string, Dec>();
  for (const p of productions) add(bySection, p.section.name, p.totalCost);

  const withSales = breakdown.rows
    .filter((r) => r.margin !== null)
    .map((r) => ({ label: r.label, sales: r.sales!, margin: r.margin!, marginPct: r.marginPct }))
    .sort((a, b) => Number(b.margin) - Number(a.margin));

  // FR-DSH-04: alerts.
  const reminderDays = Number(await getSetting('oil.reminderDays'));
  const [stockAlerts, unmapped, openOil, pending] = await Promise.all([
    activeAlerts(auth),
    db().salesLine.count({ where: { status: 'pending_mapping' } }),
    db().oilBatch.findMany({
      where: { status: 'open', ...kitchen },
      include: { material: true },
      orderBy: { date: 'asc' },
    }),
    Promise.all([
      db().purchase.count({ where: { status: 'submitted' } }),
      db().adjustment.count({ where: { status: 'submitted' } }),
      db().production.count({ where: { status: 'submitted' } }),
      db().oilBatch.count({ where: { status: { in: ['submitted', 'closing'] } } }),
      db().oilBatchIssue.count({ where: { status: 'pending', kind: 'top_up' } }),
      db().leftover.count({ where: { status: 'submitted' } }),
    ]),
  ]);

  return {
    from: q.from,
    to: q.to,
    today: { ...todayCards, cogs: undefined } as DashboardCards,
    period: { ...period, cogs: undefined } as DashboardCards,
    stockValue: {
      materials: m2(dec(matValue._sum.value?.toFixed() ?? 0)),
      finished: m2(dec(finValue._sum.value?.toFixed() ?? 0)),
    },
    daily: days.map((d) => {
      const s = salesBy.get(d) ?? zero;
      return {
        date: d,
        sales: m2(s),
        productionCost: m2(costBy.get(d) ?? zero),
        margin: m2(s.minus(cogsBy.get(d) ?? zero)),
        waste: m2(wasteBy.get(d) ?? zero),
        staffMeal: m2(mealBy.get(d) ?? zero),
      };
    }),
    purchaseByCategory: ranked(byCategory),
    purchaseBySupplier: ranked(bySupplier).slice(0, 10),
    productionBySection: ranked(bySection),
    topItems: withSales.slice(0, 5),
    // Only when the lists cannot overlap; with five or fewer items, "best" already shows them all.
    bottomItems:
      withSales.length > 5 ? withSales.slice(-Math.min(5, withSales.length - 5)).reverse() : [],
    alerts: {
      stock: stockAlerts,
      pendingApprovals: pending.reduce((a, b) => a + b, 0),
      unmappedSales: unmapped,
      oldOilBatches: openOil
        .filter((b) => daysAgo(isoDate(b.date)) > reminderDays)
        .map((b) => ({
          id: b.id,
          number: b.number,
          date: isoDate(b.date),
          material: b.material.name,
        })),
    },
  };
};
