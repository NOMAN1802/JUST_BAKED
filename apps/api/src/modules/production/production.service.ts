import { ZodError } from 'zod';
import {
  materialReturnSchema,
  productionInputSchema,
  productionListQuerySchema,
  type CostStatus,
  type MaterialReturnInput,
  type ProductionDto,
  type ProductionInput,
  type ProductionListQuery,
  type ProductionSummaryDto,
  type RecordStatus,
  type ShortageDto,
} from '@jb/contracts';
import type { Prisma } from '@jb/db';
import {
  D,
  dec,
  DomainError,
  extraCost,
  findShortages,
  needsVarianceReason,
  productionCost,
  variancePct,
  type Dec,
} from '@jb/domain';
import { writeAudit, type AuditMeta } from '../../lib/audit';
import { isoDate, todayDhaka, toDate } from '../../lib/dates';
import { pageMeta } from '../../lib/http';
import { nextNumber } from '../../lib/numbering';
import { resolveKitchen, resolveStore } from '../../lib/org';
import { peopleById, personOf } from '../../lib/people';
import { db, type Db } from '../../lib/prisma';
import { getSetting } from '../../lib/settings';
import {
  assertDateAllowed,
  assertEditable,
  assertNotOwnRecord,
  assertStatus,
} from '../../lib/workflow';
import type { AuthContext } from '../../types/express';
import { AppError } from '../../utils/AppError';
import { notifyRoles, notifyUser } from '../notifications/notify';
import {
  estimateVersion,
  foodItemRef,
  ingredientOf,
  versionInclude,
} from '../recipes/recipes.service';
import { recostProduction } from './production.costing';
import {
  consumeFinished,
  lockFinished,
  receiveFinished,
  removeUnusedFinishedLot,
  returnFinishedToLots,
} from '../stock/finished.service';
import { consume, lockStock, returnToLots } from '../stock/stock.service';

const s = (v: { toFixed(): string }) => v.toFixed();
const itemInclude = { section: true, unit: true } satisfies Prisma.FoodItemInclude;

const include = {
  kitchen: true,
  section: true,
  foodItem: { include: itemInclude },
  recipeVersion: true,
  oilBatch: { select: { id: true, number: true, status: true, materialId: true, kitchenId: true } },
  oilLink: true,
  lines: {
    include: {
      material: { include: { baseUnit: true } },
      foodItem: { include: { unit: true } },
      lotUses: { include: { stockLot: true, finishedLot: true } },
    },
    orderBy: { lineNo: 'asc' },
  },
  extraCosts: { include: { extraCostType: true }, orderBy: { extraCostType: { name: 'asc' } } },
  outputLots: true,
} satisfies Prisma.ProductionInclude;
type ProductionRow = Prisma.ProductionGetPayload<{ include: typeof include }>;

const yieldOf = (planned: Dec, actual: Dec | null) =>
  actual && planned.gt(0)
    ? actual.dividedBy(planned).times(100).toDecimalPlaces(1).toFixed()
    : null;

const toDto = async (c: Db, p: ProductionRow): Promise<ProductionDto> => {
  const people = await peopleById(c, [
    p.createdById,
    p.approvedById,
    p.rejectedById,
    p.reversedById,
  ]);
  const approved = p.approvedAt !== null;
  const lot = p.outputLots[0];
  const planned = dec(p.plannedOutput.toFixed());
  const actual = p.actualOutput ? dec(p.actualOutput.toFixed()) : null;
  return {
    id: p.id,
    number: p.number,
    date: isoDate(p.date),
    kitchen: { id: p.kitchen.id, name: p.kitchen.name },
    section: { id: p.section.id, name: p.section.name },
    foodItem: foodItemRef(p.foodItem),
    recipe: {
      id: p.recipeVersion.recipeId,
      versionId: p.recipeVersion.id,
      versionNo: p.recipeVersion.versionNo,
      expectedOutput: s(p.recipeVersion.expectedOutput),
    },
    batches: s(p.batches),
    plannedOutput: planned.toFixed(),
    actualOutput: actual?.toFixed() ?? null,
    yieldPct: yieldOf(planned, actual),
    status: p.status as RecordStatus,
    costStatus: p.costStatus as CostStatus | null,
    totalCost: approved ? p.totalCost.toFixed(2) : null,
    unitCost: approved && p.unitCost ? s(p.unitCost) : null,
    oilBatch: p.oilBatch
      ? { id: p.oilBatch.id, number: p.oilBatch.number, status: p.oilBatch.status }
      : null,
    note: p.note,
    lines: p.lines.map((l) => {
      const v = variancePct(l.plannedQty.toFixed(), l.actualQty.toFixed());
      return {
        id: l.id,
        lineNo: l.lineNo,
        recipeLineId: l.recipeLineId,
        ingredientType: l.ingredientType as 'material' | 'item',
        ingredient: ingredientOf(l),
        fromOilBatch: l.fromOilBatch,
        plannedQty: s(l.plannedQty),
        actualQty: s(l.actualQty),
        variancePct: v ? v.toDecimalPlaces(1).toFixed() : null,
        varianceReason: l.varianceReason,
        cost: l.cost ? l.cost.toFixed(2) : null,
        returnedQty: s(l.returnedQty),
        lots: l.lotUses.map((u) => ({
          lotNo: (u.stockLot ?? u.finishedLot)!.lotNo,
          qty: s(u.qty),
          unitCost: s(u.unitCost),
        })),
      };
    }),
    extraCosts: p.extraCosts.map((x) => ({
      id: x.id,
      extraCostType: { id: x.extraCostType.id, name: x.extraCostType.name },
      method: x.method as 'fixed_per_batch',
      value: s(x.value),
      amount: x.amount ? x.amount.toFixed(2) : null,
    })),
    estimatedCost: p.estimatedCost ? p.estimatedCost.toFixed(2) : null,
    costVariance:
      approved && p.estimatedCost ? p.totalCost.minus(p.estimatedCost).toFixed(2) : null,
    costs: approved
      ? {
          materialCost: p.materialCost.toFixed(2),
          preparedItemCost: p.preparedItemCost.toFixed(2),
          oilCost: p.oilCost.toFixed(2),
          extraCost: p.extraCost.toFixed(2),
          totalCost: p.totalCost.toFixed(2),
          unitCost: p.unitCost ? s(p.unitCost) : '0',
        }
      : null,
    outputLot: lot
      ? { id: lot.id, lotNo: lot.lotNo, qtyIn: s(lot.qtyIn), qtyRemaining: s(lot.qtyRemaining) }
      : null,
    createdBy: personOf(people, p.createdById)!,
    createdAt: p.createdAt.toISOString(),
    submittedAt: p.submittedAt?.toISOString() ?? null,
    approvedBy: personOf(people, p.approvedById),
    approvedAt: p.approvedAt?.toISOString() ?? null,
    rejectedBy: personOf(people, p.rejectedById),
    rejectedAt: p.rejectedAt?.toISOString() ?? null,
    rejectionReason: p.rejectionReason,
    reversedBy: personOf(people, p.reversedById),
    reversedAt: p.reversedAt?.toISOString() ?? null,
    reversalReason: p.reversalReason,
    updatedAt: p.updatedAt.toISOString(),
  };
};

/** FR-USR-04: kitchen staff only see their own kitchen's productions (a 404, not a hint). */
const load = async (c: Db, id: string, kitchenId: string | null) => {
  const p = await c.production.findUnique({ where: { id }, include });
  if (!p || (kitchenId && p.kitchenId !== kitchenId)) throw AppError.notFound('Production');
  return p;
};

type Parsed = ReturnType<typeof productionInputSchema.parse>;

/**
 * FR-PRD-01..06: picks the recipe version, works out planned quantities (recipe × batches, in base
 * units) and checks each actual quantity's variance reason (FR-PRD-03) and the extra costs.
 */
const build = async (c: Db, input: Parsed, kitchenId: string | null, keepVersionId?: string) => {
  const item = await c.foodItem.findUnique({
    where: { id: input.foodItemId },
    include: { recipe: true },
  });
  if (!item) throw AppError.badRequest('Food item not found', 'INVALID_REFERENCE');
  if (!item.active) throw AppError.badRequest(`${item.name} is switched off`, 'INACTIVE_REFERENCE');
  if (!item.recipe || !item.recipe.active)
    throw AppError.badRequest(`${item.name} has no active recipe`, 'NO_RECIPE');

  const versionId = input.recipeVersionId ?? keepVersionId;
  const version = await c.recipeVersion.findFirst({
    where: versionId
      ? { id: versionId, recipeId: item.recipe.id }
      : { recipeId: item.recipe.id, isActive: true },
    include: { lines: { orderBy: { lineNo: 'asc' } }, extraCosts: true },
  });
  if (!version)
    throw AppError.badRequest('Recipe version not found for this item', 'INVALID_REFERENCE');

  const batches = dec(input.batches);
  const pct = await getSetting('production.varianceReasonPct');
  const known = new Set(version.lines.map((l) => l.id));
  input.lines.forEach((l, i) => {
    if (!known.has(l.recipeLineId))
      throw AppError.badRequest(
        `Ingredient ${i + 1} is not in this recipe version`,
        'INVALID_REFERENCE',
      );
  });

  const issues: ZodError['issues'] = [];
  const lines = version.lines.map((rl, idx) => {
    const planned = dec(rl.baseQty.toFixed()).times(batches).toDecimalPlaces(3);
    const at = input.lines.findIndex((x) => x.recipeLineId === rl.id);
    const given = at >= 0 ? input.lines[at]! : null;
    const actual = given ? dec(given.actualQty) : planned;
    const reason = given?.varianceReason ?? null;
    if (needsVarianceReason(planned, actual, pct) && !reason) {
      issues.push({
        code: 'custom',
        path: ['lines', at >= 0 ? at : idx, 'varianceReason'],
        message: `Differs from the plan by more than ${pct}%; give a reason`,
        input: undefined,
      });
    }
    return {
      lineNo: idx + 1,
      recipeLineId: rl.id,
      ingredientType: rl.ingredientType,
      materialId: rl.materialId,
      foodItemId: rl.foodItemId,
      fromOilBatch: rl.fromOilBatch,
      plannedQty: planned.toFixed(3),
      actualQty: actual.toFixed(3),
      varianceReason: reason,
    };
  });
  if (issues.length) throw new ZodError(issues);

  const wanted =
    input.extraCosts ??
    version.extraCosts.map((x) => ({
      extraCostTypeId: x.extraCostTypeId,
      value: x.value.toFixed(),
    }));
  const types = await c.extraCostType.findMany({
    where: { id: { in: wanted.map((x) => x.extraCostTypeId) } },
  });
  const extraCosts = wanted.map((x, i) => {
    const t = types.find((ct) => ct.id === x.extraCostTypeId);
    if (!t) throw AppError.badRequest(`Extra cost ${i + 1}: not found`, 'INVALID_REFERENCE');
    if (!t.active) throw AppError.badRequest(`${t.name} is switched off`, 'INACTIVE_REFERENCE');
    if (t.chargeMethod === 'monthly_spread')
      throw AppError.badRequest(
        `${t.name} is spread at month end, not added per production`,
        'MONTHLY_COST',
      );
    return { extraCostTypeId: t.id, method: t.chargeMethod, value: x.value };
  });
  if (new Set(extraCosts.map((x) => x.extraCostTypeId)).size !== extraCosts.length)
    throw AppError.badRequest('An extra cost is listed twice', 'DUPLICATE');

  const oilLines = lines.filter((l) => l.fromOilBatch);
  let oilBatchId: string | null = null;
  if (oilLines.length && input.oilBatchId) {
    const batch = await c.oilBatch.findUnique({ where: { id: input.oilBatchId } });
    if (!batch || (kitchenId && batch.kitchenId !== kitchenId))
      throw AppError.badRequest('Oil batch not found', 'INVALID_REFERENCE');
    if (batch.status !== 'open')
      throw AppError.badRequest(`Oil batch ${batch.number} is not open`, 'BATCH_NOT_OPEN');
    if (oilLines.some((l) => l.materialId !== batch.materialId))
      throw AppError.badRequest(
        `Oil batch ${batch.number} holds a different oil than the recipe uses`,
        'WRONG_OIL',
      );
    oilBatchId = batch.id;
  }

  return {
    item,
    version,
    oilBatchId,
    plannedOutput: dec(version.expectedOutput.toFixed())
      .times(batches)
      .toDecimalPlaces(3)
      .toFixed(3),
    lines,
    extraCosts,
  };
};

export const listProductions = async (raw: ProductionListQuery, kitchenId: string | null) => {
  const q = productionListQuerySchema.parse(raw);
  const where: Prisma.ProductionWhereInput = {
    ...(kitchenId ? { kitchenId } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.foodItemId ? { foodItemId: q.foodItemId } : {}),
    ...(q.from || q.to
      ? {
          date: {
            ...(q.from ? { gte: toDate(q.from) } : {}),
            ...(q.to ? { lte: toDate(q.to) } : {}),
          },
        }
      : {}),
    ...(q.search
      ? {
          OR: [
            { number: { contains: q.search, mode: 'insensitive' } },
            { foodItem: { name: { contains: q.search, mode: 'insensitive' } } },
            { foodItem: { code: { contains: q.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    db().production.findMany({
      where,
      include: { kitchen: true, foodItem: { include: itemInclude } },
      orderBy: [{ date: 'desc' }, { number: 'desc' }],
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    db().production.count({ where }),
  ]);
  const people = await peopleById(
    db(),
    rows.map((r) => r.createdById),
  );
  const data: ProductionSummaryDto[] = rows.map((p) => {
    const approved = p.approvedAt !== null;
    const planned = dec(p.plannedOutput.toFixed());
    const actual = p.actualOutput ? dec(p.actualOutput.toFixed()) : null;
    return {
      id: p.id,
      number: p.number,
      date: isoDate(p.date),
      kitchen: { id: p.kitchen.id, name: p.kitchen.name },
      foodItem: foodItemRef(p.foodItem),
      batches: s(p.batches),
      plannedOutput: planned.toFixed(),
      actualOutput: actual?.toFixed() ?? null,
      yieldPct: yieldOf(planned, actual),
      status: p.status as RecordStatus,
      costStatus: p.costStatus as CostStatus | null,
      totalCost: approved ? p.totalCost.toFixed(2) : null,
      unitCost: approved && p.unitCost ? s(p.unitCost) : null,
      createdBy: personOf(people, p.createdById)!,
      createdAt: p.createdAt.toISOString(),
    };
  });
  return { data, meta: pageMeta(q.page, q.limit, total) };
};

export const getProduction = async (id: string, kitchenId: string | null) =>
  toDto(db(), await load(db(), id, kitchenId));

/** FR-PRD-01..06: saves a draft. */
export const createProduction = async (
  raw: ProductionInput,
  auth: AuthContext,
  kitchenScope: string | null,
  meta: AuditMeta,
) => {
  const input = productionInputSchema.parse(raw);
  await assertDateAllowed(input.date, auth);
  return db().$transaction(async (tx) => {
    const store = await resolveStore(tx, auth);
    const kitchen = await resolveKitchen(tx, auth, kitchenScope, store.branchId);
    const b = await build(tx, input, kitchen.id);
    const p = await tx.production.create({
      data: {
        number: await nextNumber(tx, 'production', 'PRD-'),
        date: toDate(input.date),
        branchId: store.branchId,
        storeId: store.id,
        kitchenId: kitchen.id,
        sectionId: b.item.sectionId,
        foodItemId: b.item.id,
        recipeVersionId: b.version.id,
        oilBatchId: b.oilBatchId,
        batches: input.batches,
        plannedOutput: b.plannedOutput,
        actualOutput: input.actualOutput,
        note: input.note ?? null,
        createdById: auth.userId,
        lines: { create: b.lines },
        extraCosts: { create: b.extraCosts },
      },
      include,
    });
    const dto = await toDto(tx, p);
    await writeAudit(tx, meta, {
      action: 'create',
      entity: 'production',
      entityId: p.id,
      newValue: dto,
    });
    return dto;
  });
};

export const updateProduction = async (
  id: string,
  raw: ProductionInput,
  auth: AuthContext,
  kitchenScope: string | null,
  meta: AuditMeta,
) => {
  const input = productionInputSchema.parse(raw);
  await assertDateAllowed(input.date, auth);
  return db().$transaction(async (tx) => {
    const before = await load(tx, id, kitchenScope);
    assertEditable(before, auth);
    const b = await build(
      tx,
      input,
      before.kitchenId,
      input.foodItemId === before.foodItemId ? before.recipeVersionId : undefined,
    );
    await tx.productionLine.deleteMany({ where: { productionId: id } });
    await tx.productionExtraCost.deleteMany({ where: { productionId: id } });
    const p = await tx.production.update({
      where: { id },
      data: {
        status: 'draft',
        date: toDate(input.date),
        sectionId: b.item.sectionId,
        foodItemId: b.item.id,
        recipeVersionId: b.version.id,
        oilBatchId: b.oilBatchId,
        batches: input.batches,
        plannedOutput: b.plannedOutput,
        actualOutput: input.actualOutput,
        note: input.note ?? null,
        lines: { create: b.lines },
        extraCosts: { create: b.extraCosts },
      },
      include,
    });
    const dto = await toDto(tx, p);
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'production',
      entityId: id,
      oldValue: await toDto(tx, before),
      newValue: dto,
    });
    return dto;
  });
};

export const deleteDraftProduction = async (
  id: string,
  auth: AuthContext,
  kitchenScope: string | null,
  meta: AuditMeta,
) => {
  await db().$transaction(async (tx) => {
    const p = await load(tx, id, kitchenScope);
    assertEditable(p, auth);
    await tx.production.delete({ where: { id } });
    await writeAudit(tx, meta, {
      action: 'delete',
      entity: 'production',
      entityId: id,
      oldValue: await toDto(tx, p),
    });
  });
};

/** Moves a production between statuses only if nobody else changed it first. */
const claim = async (
  tx: Db,
  id: string,
  from: string[],
  data: Prisma.ProductionUpdateManyMutationInput,
) => {
  const { count } = await tx.production.updateMany({ where: { id, status: { in: from } }, data });
  if (count !== 1)
    throw AppError.conflict(
      'This production was changed by someone else. Reload and try again.',
      'STALE',
    );
};

/** FR-PRD-07: send for the Manager's approval. The actual output must be entered by now. */
export const submitProduction = async (
  id: string,
  auth: AuthContext,
  kitchenScope: string | null,
  meta: AuditMeta,
) =>
  db().$transaction(async (tx) => {
    const p = await load(tx, id, kitchenScope);
    assertEditable(p, auth);
    await assertDateAllowed(isoDate(p.date), auth);
    if (!p.actualOutput || !p.actualOutput.gt(0))
      throw AppError.badRequest('Enter the actual output before sending for approval', 'NO_OUTPUT');
    if (p.lines.some((l) => l.fromOilBatch) && !p.oilBatchId)
      throw AppError.badRequest('Pick the open oil batch this production used', 'NO_OIL_BATCH');
    await claim(tx, id, ['draft', 'rejected'], { status: 'submitted', submittedAt: new Date() });
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'production',
      entityId: id,
      oldValue: { status: p.status },
      newValue: { status: 'submitted' },
    });
    await notifyRoles(
      tx,
      'approval_requested',
      {
        title: `Production ${p.number} needs approval`,
        body: `${p.foodItem.name} · ${s(p.actualOutput)} ${p.foodItem.unit.symbol} · ${p.kitchen.name}`,
        link: `/production/${id}`,
        entity: 'production',
        entityId: id,
      },
      { permission: 'production:approve', excludeUserId: auth.userId },
    );
    return toDto(tx, await load(tx, id, null));
  });

const stockKey = (l: {
  ingredientType: string;
  materialId: string | null;
  foodItemId: string | null;
}) => (l.ingredientType === 'material' ? `material:${l.materialId}` : `item:${l.foodItemId}`);

/**
 * FR-PRD-09 / AT-04: locks every ingredient's stock row and lists what is short. Nothing has been
 * consumed yet, so a shortage rolls the whole approval back.
 */
const assertNoShortages = async (tx: Db, p: ProductionRow) => {
  const used = p.lines.filter((l) => !l.fromOilBatch && l.actualQty.gt(0));
  const available: Record<string, Dec> = {};
  for (const key of [...new Set(used.map(stockKey))].sort()) {
    const [type, id] = key.split(':') as ['material' | 'item', string];
    available[key] =
      type === 'material'
        ? (await lockStock(tx, id, p.storeId)).qty
        : (await lockFinished(tx, id, p.storeId)).qty;
  }
  const short = findShortages(
    used.map((l) => ({ key: stockKey(l), qty: l.actualQty.toFixed() })),
    available,
  );
  if (!short.length) return;
  const shortages: ShortageDto[] = short.map((sh) => {
    const l = used.find((x) => stockKey(x) === sh.key)!;
    const ing = ingredientOf(l);
    return {
      ingredientType: l.ingredientType as 'material' | 'item',
      id: ing.id,
      code: ing.code,
      name: ing.name,
      unit: ing.unit,
      needed: sh.needed.toFixed(),
      available: sh.available.toFixed(),
    };
  });
  throw new DomainError(
    'INSUFFICIENT_STOCK',
    `Not enough stock to approve: ${shortages.map((x) => `${x.name} (need ${x.needed} ${x.unit}, have ${x.available})`).join(', ')}`,
    { shortages },
  );
};

/**
 * FR-PRD-08: consumes material lots FIFO and prepared items from finished stock, works out the
 * cost in parts (FR-CST-01, BR-04, BR-07) and adds the output to finished stock at that unit cost.
 */
export const approveProduction = async (
  id: string,
  auth: AuthContext,
  kitchenScope: string | null,
  meta: AuditMeta,
) =>
  db().$transaction(
    async (tx) => {
      const p = await load(tx, id, kitchenScope);
      assertStatus(p, 'submitted');
      assertNotOwnRecord(p, auth);
      await assertNoShortages(tx, p);
      // FR-CST-05: what the recipe says this should cost, at today's FIFO prices, before stock moves.
      const version = await tx.recipeVersion.findUniqueOrThrow({
        where: { id: p.recipeVersionId },
        include: versionInclude,
      });
      const estimate = (await estimateVersion(tx, version, p.storeId)).total.times(
        p.batches.toFixed(),
      );
      if (p.lines.some((l) => l.fromOilBatch)) {
        if (!p.oilBatch || p.oilBatch.status !== 'open')
          throw AppError.conflict(
            `Oil batch ${p.oilBatch?.number ?? ''} is not open any more. Send it back to pick an open batch.`,
            'BATCH_NOT_OPEN',
          );
        await tx.oilBatchLink.create({ data: { batchId: p.oilBatch.id, productionId: p.id } });
      }
      await claim(tx, id, ['submitted'], {
        status: 'approved',
        approvedById: auth.userId,
        approvedAt: new Date(),
      });

      const move = {
        storeId: p.storeId,
        branchId: p.branchId,
        txnId: p.id,
        txnRef: p.number,
        txnDate: p.date,
        userId: auth.userId,
      };
      let materialCost = new D(0);
      let preparedItemCost = new D(0);
      for (const l of p.lines) {
        if (l.fromOilBatch || !l.actualQty.gt(0)) continue;
        const taken =
          l.ingredientType === 'material'
            ? await consume(tx, {
                ...move,
                materialId: l.materialId!,
                txnType: 'production_use',
                qty: l.actualQty.toFixed(),
              })
            : await consumeFinished(tx, {
                ...move,
                foodItemId: l.foodItemId!,
                txnType: 'production_use',
                qty: l.actualQty.toFixed(),
              });
        await tx.productionLotUse.createMany({
          data: taken.allocations.map((a) => ({
            productionLineId: l.id,
            stockLotId: l.ingredientType === 'material' ? a.lotId : null,
            finishedLotId: l.ingredientType === 'item' ? a.lotId : null,
            qty: a.qty.toFixed(3),
            unitCost: a.unitCost.toFixed(6),
          })),
        });
        await tx.productionLine.update({
          where: { id: l.id },
          data: { cost: taken.totalCost.toFixed(2) },
        });
        if (l.ingredientType === 'material') materialCost = materialCost.plus(taken.totalCost);
        else preparedItemCost = preparedItemCost.plus(taken.totalCost);
      }

      let extras = new D(0);
      for (const x of p.extraCosts) {
        const amount = extraCost({
          method: x.method as 'fixed_per_batch',
          value: x.value.toFixed(),
          batches: p.batches.toFixed(),
          materialCost,
        });
        extras = extras.plus(amount);
        await tx.productionExtraCost.update({
          where: { id: x.id },
          data: { amount: amount.toFixed(2) },
        });
      }

      // The oil-batch share is added when the batch closes (Phase 6); until then the cost is provisional.
      const cost = productionCost({
        materialCost,
        preparedItemCost,
        oilCost: 0,
        extraCost: extras,
        actualOutput: p.actualOutput!.toFixed(),
        plannedOutput: p.plannedOutput.toFixed(),
      });
      const costStatus: CostStatus = p.lines.some((l) => l.fromOilBatch) ? 'provisional' : 'final';
      await tx.production.update({
        where: { id },
        data: {
          costStatus,
          estimatedCost: estimate.toFixed(2),
          materialCost: materialCost.toFixed(2),
          preparedItemCost: preparedItemCost.toFixed(2),
          oilCost: '0',
          extraCost: extras.toFixed(2),
          totalCost: cost.totalCost.toFixed(2),
          unitCost: cost.unitCost.toDecimalPlaces(6).toFixed(6),
        },
      });
      await receiveFinished(tx, {
        ...move,
        foodItemId: p.foodItemId,
        txnType: 'production',
        qty: p.actualOutput!.toFixed(),
        unitCost: cost.unitCost.toDecimalPlaces(6),
        kitchenId: p.kitchenId,
        productionId: p.id,
        source: 'production',
      });
      await writeAudit(tx, meta, {
        action: 'approve',
        entity: 'production',
        entityId: id,
        oldValue: { status: 'submitted' },
        newValue: {
          status: 'approved',
          totalCost: cost.totalCost.toFixed(2),
          unitCost: cost.unitCost.toDecimalPlaces(6).toFixed(),
        },
      });
      await notifyUser(tx, p.createdById, 'approval_result', {
        title: `Production ${p.number} approved`,
        body: `${p.foodItem.name} added to finished stock.`,
        link: `/production/${id}`,
        entity: 'production',
        entityId: id,
      });
      return toDto(tx, await load(tx, id, null));
    },
    { timeout: 30_000 },
  );

export const rejectProduction = async (
  id: string,
  reason: string,
  auth: AuthContext,
  kitchenScope: string | null,
  meta: AuditMeta,
) =>
  db().$transaction(async (tx) => {
    const p = await load(tx, id, kitchenScope);
    assertStatus(p, 'submitted');
    assertNotOwnRecord(p, auth);
    await claim(tx, id, ['submitted'], {
      status: 'rejected',
      rejectedById: auth.userId,
      rejectedAt: new Date(),
      rejectionReason: reason,
    });
    await writeAudit(tx, meta, {
      action: 'reject',
      entity: 'production',
      entityId: id,
      newValue: { status: 'rejected', reason },
    });
    await notifyUser(tx, p.createdById, 'approval_result', {
      title: `Production ${p.number} was rejected`,
      body: reason,
      link: `/production/${id}`,
      entity: 'production',
      entityId: id,
    });
    return toDto(tx, await load(tx, id, null));
  });

/**
 * FR-PRD-10 / BR-13: the Admin reverses an approved production. Materials and prepared items go
 * back to the lots they came from and the output is taken out. Blocked once the output is used.
 */
export const reverseProduction = async (
  id: string,
  reason: string,
  auth: AuthContext,
  kitchenScope: string | null,
  meta: AuditMeta,
) =>
  db().$transaction(
    async (tx) => {
      const p = await load(tx, id, kitchenScope);
      assertStatus(p, 'approved');
      const lot = p.outputLots[0];
      if (lot && !lot.qtyRemaining.equals(lot.qtyIn)) {
        throw AppError.conflict(
          `Output lot ${lot.lotNo} has already been used (${s(lot.qtyRemaining)} of ${s(lot.qtyIn)} left), so this production cannot be reversed`,
          'OUTPUT_USED',
        );
      }
      if (p.oilLink) {
        if (p.oilBatch && p.oilBatch.status !== 'open')
          throw AppError.conflict(
            `Its oil batch ${p.oilBatch.number} is ${p.oilBatch.status}, so the oil cost has been shared out. It cannot be reversed.`,
            'BATCH_CLOSED',
          );
        await tx.oilBatchLink.delete({ where: { productionId: p.id } });
      }
      if (p.lines.some((l) => l.returnedQty.gt(0)))
        throw AppError.conflict(
          'Material has been returned from this production, so it cannot be reversed',
          'HAS_RETURNS',
        );
      await claim(tx, id, ['approved'], {
        status: 'reversed',
        reversedById: auth.userId,
        reversedAt: new Date(),
        reversalReason: reason,
      });
      const move = {
        storeId: p.storeId,
        branchId: p.branchId,
        txnId: p.id,
        txnRef: `${p.number} reversal`,
        txnDate: p.date,
        userId: auth.userId,
      };
      if (lot)
        await removeUnusedFinishedLot(tx, lot.id, {
          ...move,
          foodItemId: p.foodItemId,
          txnType: 'production',
        });
      for (const l of p.lines) {
        const returns = l.lotUses.map((u) => ({
          lotId: (u.stockLotId ?? u.finishedLotId)!,
          qty: u.qty.toFixed(),
        }));
        if (!returns.length) continue;
        if (l.ingredientType === 'material')
          await returnToLots(tx, returns, {
            ...move,
            materialId: l.materialId!,
            txnType: 'production_use',
          });
        else
          await returnFinishedToLots(tx, returns, {
            ...move,
            foodItemId: l.foodItemId!,
            txnType: 'production_use',
          });
      }
      await writeAudit(tx, meta, {
        action: 'reverse',
        entity: 'production',
        entityId: id,
        newValue: { status: 'reversed', reason },
      });
      return toDto(tx, await load(tx, id, null));
    },
    { timeout: 30_000 },
  );

/**
 * FR-LFT-05: unused material from an approved production goes back to the lots it was taken from
 * (last lot first, at that lot's cost). The production's material cost falls by the same value
 * and its output is re-costed.
 */
export const returnMaterial = async (
  id: string,
  raw: MaterialReturnInput,
  auth: AuthContext,
  kitchenScope: string | null,
  meta: AuditMeta,
) => {
  const input = materialReturnSchema.parse(raw);
  return db().$transaction(
    async (tx) => {
      const p = await load(tx, id, kitchenScope);
      assertStatus(p, 'approved');
      const line = p.lines.find((l) => l.id === input.productionLineId);
      if (!line) throw AppError.notFound('Ingredient');
      if (line.ingredientType !== 'material' || line.fromOilBatch)
        throw AppError.badRequest(
          'Only raw materials taken from the store can be returned',
          'NOT_RETURNABLE',
        );
      const uses = [...line.lotUses].sort(
        (a, b) =>
          a.stockLot!.receivedDate.getTime() - b.stockLot!.receivedDate.getTime() ||
          a.stockLot!.createdAt.getTime() - b.stockLot!.createdAt.getTime(),
      );
      const held = uses.reduce((a, u) => a.plus(u.qty.toFixed()), new D(0));
      const qty = dec(input.qty);
      if (qty.gt(held))
        throw AppError.badRequest(
          `At most ${held.toString()} ${line.material!.baseUnit.symbol} can be returned`,
          'TOO_MUCH',
        );

      let left = qty;
      let value = new D(0);
      const returns: { lotId: string; qty: string }[] = [];
      for (const u of uses.reverse()) {
        if (left.lte(0)) break;
        const take = D.min(left, dec(u.qty.toFixed()));
        returns.push({ lotId: u.stockLotId!, qty: take.toFixed(3) });
        value = value.plus(take.times(u.unitCost.toFixed()));
        const rest = dec(u.qty.toFixed()).minus(take);
        if (rest.isZero()) await tx.productionLotUse.delete({ where: { id: u.id } });
        else
          await tx.productionLotUse.update({ where: { id: u.id }, data: { qty: rest.toFixed(3) } });
        left = left.minus(take);
      }
      const ret = await tx.materialReturn.create({
        data: {
          number: await nextNumber(tx, 'material_return', 'RET-'),
          date: toDate(todayDhaka()),
          productionId: p.id,
          productionLineId: line.id,
          qty: qty.toFixed(3),
          value: value.toFixed(2),
          note: input.note ?? null,
          createdById: auth.userId,
        },
      });
      await returnToLots(tx, returns, {
        materialId: line.materialId!,
        storeId: p.storeId,
        branchId: p.branchId,
        txnType: 'return',
        txnId: ret.id,
        txnRef: `${ret.number} from ${p.number}`,
        txnDate: toDate(todayDhaka()),
        userId: auth.userId,
      });
      await tx.productionLine.update({
        where: { id: line.id },
        data: {
          returnedQty: { increment: qty.toFixed(3) },
          cost: dec(line.cost?.toFixed() ?? '0')
            .minus(value)
            .toFixed(2),
        },
      });
      await recostProduction(
        tx,
        p.id,
        { materialCost: dec(p.materialCost.toFixed()).minus(value) },
        { ref: `${ret.number} material returned`, userId: auth.userId },
      );
      await writeAudit(tx, meta, {
        action: 'create',
        entity: 'material_return',
        entityId: ret.id,
        newValue: {
          production: p.number,
          material: line.material!.code,
          qty: qty.toFixed(),
          value: value.toFixed(2),
        },
      });
      return toDto(tx, await load(tx, id, null));
    },
    { timeout: 30_000 },
  );
};
