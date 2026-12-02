import {
  costBreakdownQuerySchema,
  monthEndRunSchema,
  monthSchema,
  varianceQuerySchema,
  type CostBreakdownDto,
  type CostBreakdownQuery,
  type CostBreakdownRow,
  type MonthEndRunInput,
  type MonthEndStatusDto,
  type MonthlySpreadDto,
  type VarianceQuery,
  type VarianceRow,
} from '@jb/contracts';
import type { Prisma } from '@jb/db';
import {
  D,
  dec,
  margin,
  monthHasEnded,
  monthOf,
  monthRange,
  previousMonth,
  spreadMonthly,
  type Dec,
} from '@jb/domain';
import { writeAudit, type AuditMeta } from '../../lib/audit';
import { isoDate, toDate } from '../../lib/dates';
import { peopleById, personOf } from '../../lib/people';
import { db, type Db } from '../../lib/prisma';
import { AppError } from '../../utils/AppError';
import { recostProduction } from '../production/production.costing';

const spreadInclude = { extraCostType: true } satisfies Prisma.MonthlySpreadInclude;
type SpreadRow = Prisma.MonthlySpreadGetPayload<{ include: typeof spreadInclude }>;

const toSpreadDto = (
  s: SpreadRow,
  people: Map<string, { id: string; name: string }>,
): MonthlySpreadDto => ({
  id: s.id,
  month: s.month,
  extraCostType: { id: s.extraCostType.id, name: s.extraCostType.name },
  amount: s.amount.toFixed(2),
  basisTotal: s.basisTotal.toFixed(2),
  productionCount: s.productionCount,
  unallocated: s.unallocated.toFixed(2),
  runBy: personOf(people, s.runById),
  runAt: s.runAt.toISOString(),
});

const monthlyTypes = (c: Db) =>
  c.extraCostType.findMany({
    where: { chargeMethod: 'monthly_spread' },
    include: { sections: { include: { section: true } } },
    orderBy: { name: 'asc' },
  });

/** FR-CST-03: the monthly cost types and whether `month` has been spread for each. */
export const monthEndStatus = async (rawMonth: string): Promise<MonthEndStatusDto> => {
  const month = monthSchema.parse(rawMonth);
  const [types, spreads] = await Promise.all([
    monthlyTypes(db()),
    db().monthlySpread.findMany({ where: { month }, include: spreadInclude }),
  ]);
  const people = await peopleById(
    db(),
    spreads.map((s) => s.runById),
  );
  return {
    month,
    types: types
      .filter((t) => t.active || spreads.some((s) => s.extraCostTypeId === t.id))
      .map((t) => {
        const s = spreads.find((x) => x.extraCostTypeId === t.id);
        return {
          id: t.id,
          name: t.name,
          defaultValue: t.defaultValue.toFixed(2),
          sections: t.sections.map((x) => x.section.name),
          spread: s ? toSpreadDto(s, people) : null,
        };
      }),
  };
};

/**
 * FR-CST-03 / BR-08: spreads each monthly amount over the month's approved productions in the
 * sections it applies to, in proportion to material cost, and re-costs those productions. Each
 * cost type runs once per month; types already spread are skipped. `userId` is null for the worker.
 */
export const runMonthEnd = async (
  raw: MonthEndRunInput,
  userId: string | null,
  meta: AuditMeta,
  now = new Date(),
): Promise<MonthEndStatusDto> => {
  const input = monthEndRunSchema.parse(raw);
  if (!monthHasEnded(input.month, now))
    throw AppError.badRequest(
      `${input.month} has not ended yet. Monthly costs are spread after month end.`,
      'MONTH_NOT_ENDED',
    );
  const { from, to } = monthRange(input.month);
  const types = (await monthlyTypes(db())).filter((t) => t.active);

  for (const t of types) {
    const override = input.amounts.find((a) => a.extraCostTypeId === t.id);
    const amount = dec(override?.amount ?? t.defaultValue.toFixed()).toDecimalPlaces(2);
    await db().$transaction(
      async (tx) => {
        if (
          await tx.monthlySpread.findUnique({
            where: { month_extraCostTypeId: { month: input.month, extraCostTypeId: t.id } },
          })
        )
          return;
        const sectionIds = t.sections.map((x) => x.sectionId);
        const productions = await tx.production.findMany({
          where: {
            status: 'approved',
            date: { gte: toDate(from), lte: toDate(to) },
            ...(sectionIds.length ? { sectionId: { in: sectionIds } } : {}),
          },
          orderBy: [{ date: 'asc' }, { number: 'asc' }],
        });
        const shares = spreadMonthly(
          amount,
          productions.map((p) => ({ productionId: p.id, materialCost: p.materialCost.toFixed() })),
        );
        const basis = productions.reduce((a, p) => a.plus(p.materialCost.toFixed()), new D(0));
        const spread = await tx.monthlySpread.create({
          data: {
            month: input.month,
            extraCostTypeId: t.id,
            amount: amount.toFixed(2),
            basisTotal: basis.toFixed(2),
            productionCount: productions.length,
            unallocated: productions.length ? '0' : amount.toFixed(2),
            runById: userId,
          },
        });
        for (const sh of shares) {
          await tx.productionExtraCost.create({
            data: {
              productionId: sh.productionId,
              extraCostTypeId: t.id,
              method: 'monthly_spread',
              value: amount.toFixed(2),
              amount: sh.amount.toFixed(2),
              spreadId: spread.id,
            },
          });
          await recostProduction(
            tx,
            sh.productionId,
            {},
            {
              ref: `${input.month} ${t.name}`,
              userId,
            },
          );
        }
        await writeAudit(tx, meta, {
          action: 'create',
          entity: 'monthly_spread',
          entityId: spread.id,
          newValue: {
            month: input.month,
            type: t.name,
            amount: amount.toFixed(2),
            productions: productions.length,
          },
        });
      },
      { timeout: 120_000 },
    );
  }
  return monthEndStatus(input.month);
};

// ───────────────────────── FR-CST-04: cost breakdown ─────────────────────────

const zero = () => ({
  productions: 0,
  provisional: 0,
  output: new D(0),
  purchasePrice: new D(0),
  purchaseCharges: new D(0),
  materialCost: new D(0),
  preparedItemCost: new D(0),
  oilCost: new D(0),
  extraCost: new D(0),
  monthlyCost: new D(0),
  monthlyEstimate: new D(0),
  totalCost: new D(0),
  wasteCost: new D(0),
  staffMealCost: new D(0),
  sales: new D(0),
  cogs: new D(0),
  salesLines: 0,
});
type Acc = ReturnType<typeof zero>;
const money = (v: Dec) => v.toFixed(2);

/** Rate per ৳ of material cost for each monthly type in a month: amount ÷ basis, if spread. */
const spreadRates = async (c: Db, months: string[]) => {
  const spreads = await c.monthlySpread.findMany({ where: { month: { in: months } } });
  const rate = new Map<string, Dec>();
  for (const s of spreads)
    if (s.basisTotal.gt(0))
      rate.set(
        `${s.month}:${s.extraCostTypeId}`,
        dec(s.amount.toFixed()).dividedBy(s.basisTotal.toFixed()),
      );
  return { spreads, rate };
};

/**
 * FR-CST-04 / PRD Part D: purchase price and charges of the materials used, production cost in
 * parts, monthly costs (spread or estimated), output, unit cost, and waste — grouped by item,
 * section, kitchen, day or month. Sales and margin come from imported sales (Phase 8).
 */
export const costBreakdown = async (raw: CostBreakdownQuery): Promise<CostBreakdownDto> => {
  const q = costBreakdownQuerySchema.parse(raw);
  const range = { gte: toDate(q.from), lte: toDate(q.to) };
  const productions = await db().production.findMany({
    where: {
      status: 'approved',
      date: range,
      ...(q.foodItemId ? { foodItemId: q.foodItemId } : {}),
      ...(q.sectionId ? { sectionId: q.sectionId } : {}),
      ...(q.kitchenId ? { kitchenId: q.kitchenId } : {}),
    },
    include: {
      foodItem: { include: { unit: true } },
      kitchen: true,
      section: true,
      extraCosts: true,
      lines: {
        include: { lotUses: { include: { stockLot: { include: { purchaseLine: true } } } } },
      },
    },
  });
  const leftovers = await db().leftover.findMany({
    where: {
      effect: { in: ['waste', 'staff_meal'] },
      postedAt: { not: null },
      date: range,
      ...(q.foodItemId ? { foodItemId: q.foodItemId } : {}),
      ...(q.sectionId ? { foodItem: { sectionId: q.sectionId } } : {}),
      ...(q.kitchenId ? { kitchenId: q.kitchenId } : {}),
    },
    include: { foodItem: { include: { unit: true, section: true } }, kitchen: true },
  });

  // FR-CST-03: months in range that are not spread yet get an estimate at the previous month's rate.
  const types = await monthlyTypes(db());
  const months = [...new Set(productions.map((p) => monthOf(p.date)))];
  const { spreads, rate } = await spreadRates(db(), [...months, ...months.map(previousMonth)]);
  const spreadDone = new Set(spreads.map((s) => `${s.month}:${s.extraCostTypeId}`));

  const keyOf = (r: {
    foodItem: { id: string; name: string; unit: { symbol: string } };
    section: { id: string; name: string };
    kitchen: { id: string; name: string };
    date: Date;
  }) => {
    switch (q.groupBy) {
      case 'item':
        return { key: r.foodItem.id, label: r.foodItem.name, unit: r.foodItem.unit.symbol };
      case 'section':
        return { key: r.section.id, label: r.section.name, unit: null };
      case 'kitchen':
        return { key: r.kitchen.id, label: r.kitchen.name, unit: null };
      case 'day':
        return { key: isoDate(r.date), label: isoDate(r.date), unit: null };
      default:
        return { key: monthOf(r.date), label: monthOf(r.date), unit: null };
    }
  };

  const groups = new Map<string, { label: string; unit: string | null; acc: Acc }>();
  const accFor = (k: { key: string; label: string; unit: string | null }) => {
    let g = groups.get(k.key);
    if (!g) groups.set(k.key, (g = { label: k.label, unit: k.unit, acc: zero() }));
    return g.acc;
  };
  const total = zero();

  for (const p of productions) {
    const a = accFor(keyOf(p));
    let price = new D(0);
    let landed = new D(0);
    for (const l of p.lines)
      for (const u of l.lotUses) {
        if (!u.stockLot) continue;
        const qty = dec(u.qty.toFixed());
        landed = landed.plus(qty.times(u.unitCost.toFixed()));
        price = price.plus(
          qty.times(u.stockLot.purchaseLine?.basePrice.toFixed() ?? u.unitCost.toFixed()),
        );
      }
    const monthly = p.extraCosts
      .filter((x) => x.method === 'monthly_spread')
      .reduce((s, x) => s.plus(x.amount?.toFixed() ?? '0'), new D(0));
    const m = monthOf(p.date);
    let estimate = new D(0);
    for (const t of types) {
      const applies =
        t.sections.length === 0 || t.sections.some((x) => x.sectionId === p.sectionId);
      if (!applies || spreadDone.has(`${m}:${t.id}`)) continue;
      const r = rate.get(`${previousMonth(m)}:${t.id}`);
      if (r) estimate = estimate.plus(r.times(p.materialCost.toFixed()));
    }
    for (const acc of [a, total]) {
      acc.productions += 1;
      if (p.costStatus === 'provisional') acc.provisional += 1;
      acc.output = acc.output.plus(p.actualOutput?.toFixed() ?? '0');
      acc.purchasePrice = acc.purchasePrice.plus(price);
      acc.purchaseCharges = acc.purchaseCharges.plus(landed.minus(price));
      acc.materialCost = acc.materialCost.plus(p.materialCost.toFixed());
      acc.preparedItemCost = acc.preparedItemCost.plus(p.preparedItemCost.toFixed());
      acc.oilCost = acc.oilCost.plus(p.oilCost.toFixed());
      acc.extraCost = acc.extraCost.plus(p.extraCost.toFixed());
      acc.monthlyCost = acc.monthlyCost.plus(monthly);
      acc.monthlyEstimate = acc.monthlyEstimate.plus(estimate);
      acc.totalCost = acc.totalCost.plus(p.totalCost.toFixed());
    }
  }
  // Step 6 (BR-09/10): imported sales and their cost of goods sold, FIFO from finished lots.
  const sales = await db().salesLine.findMany({
    where: {
      status: 'posted',
      saleDate: range,
      ...(q.foodItemId ? { foodItemId: q.foodItemId } : {}),
      ...(q.sectionId ? { foodItem: { sectionId: q.sectionId } } : {}),
      ...(q.kitchenId ? { kitchenId: q.kitchenId } : {}),
    },
    include: { foodItem: { include: { unit: true, section: true } } },
  });
  const kitchens = new Map((await db().kitchen.findMany()).map((k) => [k.id, k]));
  for (const sl of sales) {
    const kitchen = kitchens.get(sl.kitchenId ?? '') ?? { id: 'none', name: 'No kitchen' };
    const a = accFor(
      keyOf({ foodItem: sl.foodItem!, section: sl.foodItem!.section, kitchen, date: sl.saleDate }),
    );
    for (const acc of [a, total]) {
      acc.sales = acc.sales.plus(sl.netAmount.toFixed());
      acc.cogs = acc.cogs.plus(sl.cogs?.toFixed() ?? '0');
      acc.salesLines += 1;
    }
  }

  for (const l of leftovers) {
    const a = accFor(keyOf({ ...l, section: l.foodItem.section }));
    for (const acc of [a, total]) {
      if (l.effect === 'waste') acc.wasteCost = acc.wasteCost.plus(l.cost.toFixed());
      else acc.staffMealCost = acc.staffMealCost.plus(l.cost.toFixed());
    }
  }

  const salesPart = (acc: Acc) => {
    if (!acc.salesLines) return { sales: null, cogs: null, margin: null, marginPct: null };
    const m = margin(acc.sales, acc.cogs);
    return {
      sales: money(acc.sales),
      cogs: money(acc.cogs),
      margin: money(m.grossMargin),
      marginPct: m.marginPct ? m.marginPct.toDecimalPlaces(1).toFixed() : null,
    };
  };
  const common = (acc: Acc) => ({
    productions: acc.productions,
    provisional: acc.provisional,
    purchasePrice: money(acc.purchasePrice),
    purchaseCharges: money(acc.purchaseCharges),
    materialCost: money(acc.materialCost),
    preparedItemCost: money(acc.preparedItemCost),
    oilCost: money(acc.oilCost),
    extraCost: money(acc.extraCost),
    monthlyCost: money(acc.monthlyCost),
    monthlyEstimate: money(acc.monthlyEstimate),
    totalCost: money(acc.totalCost),
    wasteCost: money(acc.wasteCost),
    staffMealCost: money(acc.staffMealCost),
    ...salesPart(acc),
  });
  const rows: CostBreakdownRow[] = [...groups.entries()]
    .map(([key, g]) => ({
      key,
      label: g.label,
      unit: g.unit,
      output: q.groupBy === 'item' ? g.acc.output.toFixed() : null,
      unitCost:
        q.groupBy === 'item' && g.acc.output.gt(0)
          ? g.acc.totalCost.dividedBy(g.acc.output).toDecimalPlaces(4).toFixed()
          : null,
      ...common(g.acc),
    }))
    .sort((x, y) =>
      q.groupBy === 'day' || q.groupBy === 'month'
        ? x.key.localeCompare(y.key)
        : x.label.localeCompare(y.label),
    );
  return { from: q.from, to: q.to, groupBy: q.groupBy, rows, totals: common(total) };
};

/** FR-CST-05: actual vs recipe-estimated cost and actual vs expected output, biggest gaps first. */
export const costVariance = async (raw: VarianceQuery): Promise<VarianceRow[]> => {
  const q = varianceQuerySchema.parse(raw);
  const rows = await db().production.findMany({
    where: {
      status: 'approved',
      date: { gte: toDate(q.from), lte: toDate(q.to) },
      ...(q.foodItemId ? { foodItemId: q.foodItemId } : {}),
    },
    include: { foodItem: { include: { unit: true } }, kitchen: true },
  });
  return rows
    .map((p) => {
      const est = p.estimatedCost ? dec(p.estimatedCost.toFixed()) : null;
      const diff = est ? dec(p.totalCost.toFixed()).minus(est) : null;
      const planned = dec(p.plannedOutput.toFixed());
      const actual = dec(p.actualOutput!.toFixed());
      return {
        production: { id: p.id, number: p.number, date: isoDate(p.date) },
        foodItem: {
          id: p.foodItem.id,
          code: p.foodItem.code,
          name: p.foodItem.name,
          unit: p.foodItem.unit.symbol,
        },
        kitchen: p.kitchen.name,
        estimatedCost: est ? money(est) : null,
        totalCost: p.totalCost.toFixed(2),
        costVariance: diff ? money(diff) : null,
        costVariancePct:
          diff && est && est.gt(0)
            ? diff.dividedBy(est).times(100).toDecimalPlaces(1).toFixed()
            : null,
        plannedOutput: planned.toFixed(),
        actualOutput: actual.toFixed(),
        outputVariance: actual.minus(planned).toFixed(),
        yieldPct: planned.gt(0)
          ? actual.dividedBy(planned).times(100).toDecimalPlaces(1).toFixed()
          : null,
        costStatus: p.costStatus,
      };
    })
    .sort((a, b) =>
      dec(b.costVariancePct ?? 0)
        .abs()
        .comparedTo(dec(a.costVariancePct ?? 0).abs()),
    );
};
