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
import { Prisma } from '@jb/db';
import {
  D,
  dec,
  margin,
  monthHasEnded,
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

type Num = string | null;
const raw = Prisma.raw;
const n = (v: Num) => new D(v ?? 0);

/**
 * FR-CST-04 / PRD Part D: purchase price and charges of the materials used, production cost in
 * parts, monthly costs (spread or estimated), output, unit cost, and waste — grouped by item,
 * section, kitchen, day or month. Sales and margin come from imported sales (Phase 8).
 *
 * NFR-01: Postgres adds up each part per group (numeric sums are exact); only the labels and the
 * monthly estimate are worked out here, so 12 months of data never loads row by row.
 */
export const costBreakdown = async (rawQuery: CostBreakdownQuery): Promise<CostBreakdownDto> => {
  const q = costBreakdownQuerySchema.parse(rawQuery);

  /** The group key of a row, from its item, section, kitchen and date columns. */
  const keyOf = (item: string, section: string, kitchen: string, date: string) => {
    switch (q.groupBy) {
      case 'item':
        return raw(`${item}::text`);
      case 'section':
        return raw(`${section}::text`);
      case 'kitchen':
        return raw(`COALESCE(${kitchen}::text, 'none')`);
      case 'day':
        return raw(`to_char(${date}, 'YYYY-MM-DD')`);
      default:
        return raw(`to_char(${date}, 'YYYY-MM')`);
    }
  };
  /** Date range and the optional item, section and kitchen filters. */
  const where = (item: string, section: string, kitchen: string, date: string) => Prisma.sql`
    ${raw(date)} BETWEEN ${q.from}::date AND ${q.to}::date
    ${q.foodItemId ? Prisma.sql`AND ${raw(item)} = ${q.foodItemId}::uuid` : Prisma.empty}
    ${q.sectionId ? Prisma.sql`AND ${raw(section)} = ${q.sectionId}::uuid` : Prisma.empty}
    ${q.kitchenId ? Prisma.sql`AND ${raw(kitchen)} = ${q.kitchenId}::uuid` : Prisma.empty}`;
  const P = ['p."foodItemId"', 'p."sectionId"', 'p."kitchenId"', 'p.date'] as const;
  const pKey = keyOf(...P);
  const pWhere = Prisma.sql`p.status = 'approved' AND ${where(...P)}`;
  const S = ['s."foodItemId"', 'f."sectionId"', 's."kitchenId"', 's."saleDate"'] as const;
  const L = ['o."foodItemId"', 'f."sectionId"', 'o."kitchenId"', 'o.date'] as const;

  const [prod, uses, spreadShares, sales, leftovers, types] = await Promise.all([
    // Monthly estimates need month and section, so productions are split by both as well.
    db().$queryRaw<
      {
        gkey: string;
        month: string;
        sectionId: string;
        productions: number;
        provisional: number;
        output: Num;
        materialCost: Num;
        preparedItemCost: Num;
        oilCost: Num;
        extraCost: Num;
        totalCost: Num;
      }[]
    >`
      SELECT ${pKey} AS gkey, to_char(p.date, 'YYYY-MM') AS month, p."sectionId"::text AS "sectionId",
        COUNT(*)::int AS productions,
        (COUNT(*) FILTER (WHERE p."costStatus" = 'provisional'))::int AS provisional,
        SUM(p."actualOutput")::text AS output,
        SUM(p."materialCost")::text AS "materialCost",
        SUM(p."preparedItemCost")::text AS "preparedItemCost",
        SUM(p."oilCost")::text AS "oilCost",
        SUM(p."extraCost")::text AS "extraCost",
        SUM(p."totalCost")::text AS "totalCost"
      FROM productions p WHERE ${pWhere}
      GROUP BY 1, 2, 3`,
    // Purchase price (the purchase line's base price) against landed cost, from the lots used.
    db().$queryRaw<{ gkey: string; landed: Num; price: Num }[]>`
      SELECT ${pKey} AS gkey,
        SUM(u.qty * u."unitCost")::text AS landed,
        SUM(u.qty * COALESCE(pl."basePrice", u."unitCost"))::text AS price
      FROM production_lot_uses u
      JOIN production_lines l ON l.id = u."productionLineId"
      JOIN productions p ON p.id = l."productionId"
      JOIN stock_lots sl ON sl.id = u."stockLotId"
      LEFT JOIN purchase_lines pl ON pl.id = sl."purchaseLineId"
      WHERE ${pWhere}
      GROUP BY 1`,
    db().$queryRaw<{ gkey: string; monthly: Num }[]>`
      SELECT ${pKey} AS gkey, SUM(x.amount)::text AS monthly
      FROM production_extra_costs x JOIN productions p ON p.id = x."productionId"
      WHERE x.method = 'monthly_spread' AND ${pWhere}
      GROUP BY 1`,
    // Step 6 (BR-09/10): imported sales and their cost of goods sold, FIFO from finished lots.
    db().$queryRaw<{ gkey: string; sales: Num; cogs: Num; lines: number }[]>`
      SELECT ${keyOf(...S)} AS gkey, SUM(s."netAmount")::text AS sales,
        SUM(s.cogs)::text AS cogs, COUNT(*)::int AS lines
      FROM sales_lines s JOIN food_items f ON f.id = s."foodItemId"
      WHERE s.status = 'posted' AND ${where(...S)}
      GROUP BY 1`,
    db().$queryRaw<{ gkey: string; waste: Num; meal: Num }[]>`
      SELECT ${keyOf(...L)} AS gkey,
        (SUM(o.cost) FILTER (WHERE o.effect = 'waste'))::text AS waste,
        (SUM(o.cost) FILTER (WHERE o.effect = 'staff_meal'))::text AS meal
      FROM leftovers o JOIN food_items f ON f.id = o."foodItemId"
      WHERE o.effect IN ('waste', 'staff_meal') AND o."postedAt" IS NOT NULL AND ${where(...L)}
      GROUP BY 1`,
    monthlyTypes(db()),
  ]);

  // FR-CST-03: months in range that are not spread yet get an estimate at the previous month's rate.
  const months = [...new Set(prod.map((p) => p.month))];
  const { spreads, rate } = await spreadRates(db(), [...months, ...months.map(previousMonth)]);
  const spreadDone = new Set(spreads.map((s) => `${s.month}:${s.extraCostTypeId}`));

  const groups = new Map<string, Acc>();
  const accFor = (key: string) => {
    let a = groups.get(key);
    if (!a) groups.set(key, (a = zero()));
    return a;
  };
  const total = zero();
  const both = (key: string, fn: (a: Acc) => void) => {
    fn(accFor(key));
    fn(total);
  };

  for (const p of prod) {
    let estimate = new D(0);
    for (const t of types) {
      const applies =
        t.sections.length === 0 || t.sections.some((x) => x.sectionId === p.sectionId);
      if (!applies || spreadDone.has(`${p.month}:${t.id}`)) continue;
      const r = rate.get(`${previousMonth(p.month)}:${t.id}`);
      if (r) estimate = estimate.plus(r.times(n(p.materialCost)));
    }
    both(p.gkey, (a) => {
      a.productions += p.productions;
      a.provisional += p.provisional;
      a.output = a.output.plus(n(p.output));
      a.materialCost = a.materialCost.plus(n(p.materialCost));
      a.preparedItemCost = a.preparedItemCost.plus(n(p.preparedItemCost));
      a.oilCost = a.oilCost.plus(n(p.oilCost));
      a.extraCost = a.extraCost.plus(n(p.extraCost));
      a.monthlyEstimate = a.monthlyEstimate.plus(estimate);
      a.totalCost = a.totalCost.plus(n(p.totalCost));
    });
  }
  for (const u of uses)
    both(u.gkey, (a) => {
      a.purchasePrice = a.purchasePrice.plus(n(u.price));
      a.purchaseCharges = a.purchaseCharges.plus(n(u.landed).minus(n(u.price)));
    });
  for (const x of spreadShares)
    both(x.gkey, (a) => (a.monthlyCost = a.monthlyCost.plus(n(x.monthly))));
  for (const s of sales)
    both(s.gkey, (a) => {
      a.sales = a.sales.plus(n(s.sales));
      a.cogs = a.cogs.plus(n(s.cogs));
      a.salesLines += s.lines;
    });
  for (const l of leftovers)
    both(l.gkey, (a) => {
      a.wasteCost = a.wasteCost.plus(n(l.waste));
      a.staffMealCost = a.staffMealCost.plus(n(l.meal));
    });

  // Labels for the groups found.
  const keys = [...groups.keys()];
  const labels = new Map<string, { label: string; unit: string | null }>();
  if (q.groupBy === 'item')
    for (const f of await db().foodItem.findMany({
      where: { id: { in: keys } },
      include: { unit: true },
    }))
      labels.set(f.id, { label: f.name, unit: f.unit.symbol });
  else if (q.groupBy === 'section')
    for (const s of await db().section.findMany({ where: { id: { in: keys } } }))
      labels.set(s.id, { label: s.name, unit: null });
  else if (q.groupBy === 'kitchen') {
    labels.set('none', { label: 'No kitchen', unit: null });
    for (const k of await db().kitchen.findMany({
      where: { id: { in: keys.filter((k) => k !== 'none') } },
    }))
      labels.set(k.id, { label: k.name, unit: null });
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
    .map(([key, acc]) => {
      const l = labels.get(key) ?? { label: key, unit: null };
      return {
        key,
        label: l.label,
        unit: l.unit,
        output: q.groupBy === 'item' ? acc.output.toFixed() : null,
        unitCost:
          q.groupBy === 'item' && acc.output.gt(0)
            ? acc.totalCost.dividedBy(acc.output).toDecimalPlaces(4).toFixed()
            : null,
        ...common(acc),
      };
    })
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
      ...(q.kitchenId ? { kitchenId: q.kitchenId } : {}),
    },
    // NFR-01: only the columns the list shows; a year is thousands of productions.
    select: {
      id: true,
      number: true,
      date: true,
      estimatedCost: true,
      totalCost: true,
      plannedOutput: true,
      actualOutput: true,
      costStatus: true,
      foodItem: {
        select: { id: true, code: true, name: true, unit: { select: { symbol: true } } },
      },
      kitchen: { select: { name: true } },
    },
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
