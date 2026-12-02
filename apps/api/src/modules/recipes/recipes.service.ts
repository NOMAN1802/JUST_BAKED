import {
  recipeCopySchema,
  recipeInputSchema,
  recipeListQuerySchema,
  type FoodItemRef,
  type IngredientRef,
  type RecipeCopyInput,
  type RecipeDto,
  type RecipeEstimateDto,
  type RecipeInput,
  type RecipeListQuery,
  type RecipeSummaryDto,
  type RecipeVersionDto,
} from '@jb/contracts';
import type { Prisma } from '@jb/db';
import {
  convertQty,
  D,
  dec,
  estimateFifoCost,
  extraCost,
  wouldCreateRecipeCycle,
  type Dec,
  type UnitDef,
} from '@jb/domain';
import { writeAudit, type AuditMeta } from '../../lib/audit';
import { pageMeta } from '../../lib/http';
import { resolveStore } from '../../lib/org';
import { peopleById, personOf } from '../../lib/people';
import { db, type Db } from '../../lib/prisma';
import type { AuthContext } from '../../types/express';
import { AppError } from '../../utils/AppError';

const s = (v: { toFixed(): string }) => v.toFixed();

const itemInclude = { section: true, unit: true } satisfies Prisma.FoodItemInclude;
type ItemRow = Prisma.FoodItemGetPayload<{ include: typeof itemInclude }>;

export const foodItemRef = (i: ItemRow): FoodItemRef => ({
  id: i.id,
  code: i.code,
  name: i.name,
  unit: i.unit.symbol,
  section: { id: i.section.id, name: i.section.name },
  isPrepared: i.isPrepared,
});

export const versionInclude = {
  batchUnit: true,
  lines: {
    include: {
      material: { include: { baseUnit: true } },
      foodItem: { include: { unit: true } },
      unit: true,
    },
    orderBy: { lineNo: 'asc' },
  },
  extraCosts: { include: { extraCostType: true } },
} satisfies Prisma.RecipeVersionInclude;
export type VersionRow = Prisma.RecipeVersionGetPayload<{ include: typeof versionInclude }>;
type LineRow = VersionRow['lines'][number];

export const ingredientOf = (l: {
  ingredientType: string;
  material: LineRow['material'];
  foodItem: LineRow['foodItem'];
}): IngredientRef =>
  l.ingredientType === 'material'
    ? {
        id: l.material!.id,
        code: l.material!.code,
        name: l.material!.name,
        unit: l.material!.baseUnit.symbol,
        isReusable: l.material!.isReusable,
      }
    : {
        id: l.foodItem!.id,
        code: l.foodItem!.code,
        name: l.foodItem!.name,
        unit: l.foodItem!.unit.symbol,
        isReusable: false,
      };

const unitDef = (u: {
  symbol: string;
  dimension: string;
  factor: { toFixed(): string };
}): UnitDef => ({
  symbol: u.symbol,
  dimension: u.dimension as UnitDef['dimension'],
  factor: u.factor.toFixed(),
});

const toVersionDto = async (c: Db, v: VersionRow, usedBy: number): Promise<RecipeVersionDto> => {
  const people = await peopleById(c, [v.createdById]);
  return {
    id: v.id,
    versionNo: v.versionNo,
    isActive: v.isActive,
    batchQty: s(v.batchQty),
    batchUnit: { id: v.batchUnit.id, symbol: v.batchUnit.symbol },
    expectedOutput: s(v.expectedOutput),
    note: v.note,
    lines: v.lines.map((l) => ({
      id: l.id,
      lineNo: l.lineNo,
      ingredientType: l.ingredientType as 'material' | 'item',
      ingredient: ingredientOf(l),
      qty: s(l.qty),
      unit: { id: l.unit.id, symbol: l.unit.symbol },
      baseQty: s(l.baseQty),
      fromOilBatch: l.fromOilBatch,
    })),
    extraCosts: v.extraCosts.map((x) => ({
      extraCostType: {
        id: x.extraCostType.id,
        name: x.extraCostType.name,
        chargeMethod: x.extraCostType.chargeMethod as 'fixed_per_batch',
      },
      value: s(x.value),
    })),
    usedBy,
    createdBy: personOf(people, v.createdById)!,
    createdAt: v.createdAt.toISOString(),
  };
};

/** Productions per recipe version; a used version is frozen (FR-RCP-04). */
const usage = async (c: Db, versionIds: string[]) => {
  if (!versionIds.length) return new Map<string, number>();
  const rows = await c.production.groupBy({
    by: ['recipeVersionId'],
    where: { recipeVersionId: { in: versionIds } },
    _count: true,
  });
  return new Map(rows.map((r) => [r.recipeVersionId, r._count]));
};

// ───────────────────────── FR-RCP-05: estimated cost ─────────────────────────

interface Estimate {
  lines: {
    lineId: string;
    qty: Dec;
    cost: Dec;
    basis: RecipeEstimateDto['lines'][number]['basis'];
  }[];
  materialCost: Dec;
  preparedItemCost: Dec;
  oilCost: Dec;
  extraCost: Dec;
  total: Dec;
  perUnit: Dec;
}

const materialEstimate = async (c: Db, materialId: string, storeId: string, qty: Dec) => {
  const lots = await c.stockLot.findMany({
    where: { materialId, storeId, qtyRemaining: { gt: 0 } },
    orderBy: [{ receivedDate: 'asc' }, { createdAt: 'asc' }],
  });
  const latest = await c.stockLot.findFirst({
    where: { materialId, storeId },
    orderBy: [{ receivedDate: 'desc' }, { createdAt: 'desc' }],
  });
  const material = await c.material.findUniqueOrThrow({ where: { id: materialId } });
  const fallback = latest
    ? latest.unitCost.toFixed()
    : material.standardPrice.gt(0)
      ? material.standardPrice.toFixed()
      : null;
  return estimateFifoCost(
    lots.map((l) => ({
      id: l.id,
      lotNo: l.lotNo,
      receivedDate: l.receivedDate.toISOString(),
      qtyRemaining: l.qtyRemaining.toFixed(),
      unitCost: l.unitCost.toFixed(),
    })),
    qty,
    fallback,
  );
};

/** A prepared item is priced from its finished lots, else from its own recipe's estimate. */
const itemEstimate = async (
  c: Db,
  foodItemId: string,
  storeId: string,
  qty: Dec,
  seen: Set<string>,
) => {
  const lots = await c.finishedLot.findMany({
    where: { foodItemId, storeId, qtyRemaining: { gt: 0 } },
    orderBy: [{ producedDate: 'asc' }, { createdAt: 'asc' }],
  });
  const latest = await c.finishedLot.findFirst({
    where: { foodItemId, storeId },
    orderBy: [{ producedDate: 'desc' }, { createdAt: 'desc' }],
  });
  let fallback: string | null = latest ? latest.unitCost.toFixed() : null;
  if (!fallback && !seen.has(foodItemId)) {
    const v = await c.recipeVersion.findFirst({
      where: { isActive: true, recipe: { foodItemId, active: true } },
      include: versionInclude,
    });
    if (v)
      fallback = (
        await estimateVersion(c, v, storeId, new Set([...seen, foodItemId]))
      ).perUnit.toFixed();
  }
  return estimateFifoCost(
    lots.map((l) => ({
      id: l.id,
      lotNo: l.lotNo,
      receivedDate: l.producedDate.toISOString(),
      qtyRemaining: l.qtyRemaining.toFixed(),
      unitCost: l.unitCost.toFixed(),
    })),
    qty,
    fallback,
  );
};

/** FR-RCP-05: one batch of a recipe version at today's FIFO lot costs. */
export const estimateVersion = async (
  c: Db,
  v: VersionRow,
  storeId: string,
  seen = new Set<string>(),
): Promise<Estimate> => {
  const lines: Estimate['lines'] = [];
  let materialCost = new D(0);
  let preparedItemCost = new D(0);
  let oilCost = new D(0);
  for (const l of v.lines) {
    const qty = dec(l.baseQty.toFixed());
    const e =
      l.ingredientType === 'material'
        ? await materialEstimate(c, l.materialId!, storeId, qty)
        : await itemEstimate(c, l.foodItemId!, storeId, qty, seen);
    lines.push({ lineId: l.id, qty, cost: e.cost, basis: e.basis });
    if (l.ingredientType === 'item') preparedItemCost = preparedItemCost.plus(e.cost);
    else if (l.fromOilBatch) oilCost = oilCost.plus(e.cost);
    else materialCost = materialCost.plus(e.cost);
  }
  const extras = v.extraCosts
    .filter((x) => x.extraCostType.chargeMethod !== 'monthly_spread')
    .reduce(
      (a, x) =>
        a.plus(
          extraCost({
            method: x.extraCostType.chargeMethod as 'fixed_per_batch',
            value: x.value.toFixed(),
            batches: 1,
            materialCost,
          }),
        ),
      new D(0),
    );
  const total = materialCost.plus(preparedItemCost).plus(oilCost).plus(extras);
  return {
    lines,
    materialCost,
    preparedItemCost,
    oilCost,
    extraCost: extras,
    total,
    perUnit: total.dividedBy(v.expectedOutput.toFixed()),
  };
};

const toEstimateDto = (e: Estimate): RecipeEstimateDto => ({
  lines: e.lines.map((l) => ({
    lineId: l.lineId,
    qty: l.qty.toFixed(),
    cost: l.cost.toFixed(2),
    basis: l.basis,
  })),
  materialCost: e.materialCost.toFixed(2),
  preparedItemCost: e.preparedItemCost.toFixed(2),
  oilCost: e.oilCost.toFixed(2),
  extraCost: e.extraCost.toFixed(2),
  totalPerBatch: e.total.toFixed(2),
  perUnit: e.perUnit.toDecimalPlaces(4).toFixed(),
});

// ───────────────────────── validation ─────────────────────────

type ParsedRecipe = ReturnType<typeof recipeInputSchema.parse>;

/** The prepared items each active recipe uses: the graph for the cycle check (FR-RCP-06). */
const recipeGraph = async (c: Db) => {
  const versions = await c.recipeVersion.findMany({
    where: { isActive: true, recipe: { active: true } },
    select: { recipe: { select: { foodItemId: true } }, lines: { select: { foodItemId: true } } },
  });
  return Object.fromEntries(
    versions.map((v) => [
      v.recipe.foodItemId,
      v.lines.map((l) => l.foodItemId).filter((x): x is string => !!x),
    ]),
  );
};

const assertNoCycle = async (c: Db, foodItemId: string, preparedIds: string[]) => {
  const cycle = wouldCreateRecipeCycle(await recipeGraph(c), foodItemId, preparedIds);
  if (!cycle) return;
  const items = await c.foodItem.findMany({ where: { id: { in: cycle } } });
  const name = (id: string) => items.find((i) => i.id === id)?.name ?? id;
  throw AppError.badRequest(
    `This recipe would go round in a circle: ${cycle.map(name).join(' → ')}`,
    'RECIPE_CYCLE',
  );
};

/** Checks every reference and converts each line to the ingredient's base unit (BR-01/02). */
const buildVersion = async (c: Db, input: ParsedRecipe) => {
  const matIds = input.lines
    .filter((l) => l.ingredientType === 'material')
    .map((l) => l.ingredientId);
  const itemIds = input.lines.filter((l) => l.ingredientType === 'item').map((l) => l.ingredientId);
  const [materials, items, units, costTypes] = await Promise.all([
    c.material.findMany({ where: { id: { in: matIds } }, include: { baseUnit: true } }),
    c.foodItem.findMany({ where: { id: { in: itemIds } }, include: { unit: true } }),
    c.unit.findMany({
      where: { id: { in: [...input.lines.map((l) => l.unitId), input.batchUnitId] } },
    }),
    c.extraCostType.findMany({
      where: { id: { in: input.extraCosts.map((x) => x.extraCostTypeId) } },
    }),
  ]);
  if (!units.some((u) => u.id === input.batchUnitId))
    throw AppError.badRequest('Batch unit not found', 'INVALID_REFERENCE');

  const lines = input.lines.map((l, i) => {
    const n = `Line ${i + 1}`;
    const unit = units.find((u) => u.id === l.unitId);
    if (!unit) throw AppError.badRequest(`${n}: unit not found`, 'INVALID_REFERENCE');
    let base: UnitDef;
    let factor: string | null;
    if (l.ingredientType === 'material') {
      const m = materials.find((x) => x.id === l.ingredientId);
      if (!m) throw AppError.badRequest(`${n}: material not found`, 'INVALID_REFERENCE');
      if (!m.active)
        throw AppError.badRequest(`${n}: ${m.name} is switched off`, 'INACTIVE_REFERENCE');
      if (l.fromOilBatch && !m.isReusable)
        throw AppError.badRequest(
          `${n}: ${m.name} is not a reusable material, so it cannot come from an oil batch`,
          'NOT_REUSABLE',
        );
      base = unitDef(m.baseUnit);
      factor = m.countToWeightFactor?.toFixed() ?? null;
    } else {
      const it = items.find((x) => x.id === l.ingredientId);
      if (!it) throw AppError.badRequest(`${n}: food item not found`, 'INVALID_REFERENCE');
      if (!it.active)
        throw AppError.badRequest(`${n}: ${it.name} is switched off`, 'INACTIVE_REFERENCE');
      if (!it.isPrepared)
        throw AppError.badRequest(
          `${n}: ${it.name} is not marked as a prepared item, so it cannot be an ingredient`,
          'NOT_PREPARED',
        );
      base = unitDef(it.unit);
      factor = it.weightPerUnitKg?.toFixed() ?? null;
    }
    const baseQty = convertQty(l.qty, unitDef(unit), base, { countToWeightFactor: factor });
    return {
      lineNo: i + 1,
      ingredientType: l.ingredientType,
      materialId: l.ingredientType === 'material' ? l.ingredientId : null,
      foodItemId: l.ingredientType === 'item' ? l.ingredientId : null,
      qty: l.qty,
      unitId: l.unitId,
      baseQty: baseQty.toDecimalPlaces(3).toFixed(3),
      fromOilBatch: l.fromOilBatch,
    };
  });

  const extraCosts = input.extraCosts.map((x, i) => {
    const t = costTypes.find((ct) => ct.id === x.extraCostTypeId);
    if (!t) throw AppError.badRequest(`Extra cost ${i + 1}: not found`, 'INVALID_REFERENCE');
    if (!t.active)
      throw AppError.badRequest(
        `Extra cost ${i + 1}: ${t.name} is switched off`,
        'INACTIVE_REFERENCE',
      );
    if (t.chargeMethod === 'monthly_spread')
      throw AppError.badRequest(
        `${t.name} is a monthly amount; it is spread over the month's production, not added per recipe`,
        'MONTHLY_COST',
      );
    return { extraCostTypeId: t.id, value: x.value };
  });

  return {
    batchQty: input.batchQty,
    batchUnitId: input.batchUnitId,
    expectedOutput: input.expectedOutput,
    note: input.note ?? null,
    lines,
    extraCosts,
    preparedIds: itemIds,
  };
};

const loadFoodItem = async (c: Db, id: string) => {
  const item = await c.foodItem.findUnique({ where: { id }, include: { recipe: true } });
  if (!item) throw AppError.badRequest('Food item not found', 'INVALID_REFERENCE');
  if (!item.active) throw AppError.badRequest(`${item.name} is switched off`, 'INACTIVE_REFERENCE');
  return item;
};

// ───────────────────────── queries ─────────────────────────

const recipeInclude = {
  foodItem: { include: itemInclude },
  versions: { orderBy: { versionNo: 'desc' } },
} satisfies Prisma.RecipeInclude;

export const listRecipes = async (raw: RecipeListQuery) => {
  const q = recipeListQuerySchema.parse(raw);
  const where: Prisma.RecipeWhereInput = {
    ...(q.active ? { active: q.active === 'true' } : {}),
    ...(q.sectionId ? { foodItem: { sectionId: q.sectionId } } : {}),
    ...(q.search
      ? {
          foodItem: {
            ...(q.sectionId ? { sectionId: q.sectionId } : {}),
            OR: [
              { code: { contains: q.search, mode: 'insensitive' } },
              { name: { contains: q.search, mode: 'insensitive' } },
            ],
          },
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    db().recipe.findMany({
      where,
      include: {
        foodItem: { include: itemInclude },
        versions: {
          include: { batchUnit: true, _count: { select: { lines: true } } },
          orderBy: { versionNo: 'desc' },
        },
      },
      orderBy: { foodItem: { code: 'asc' } },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    db().recipe.count({ where }),
  ]);
  const data: RecipeSummaryDto[] = rows.map((r) => {
    const v = r.versions.find((x) => x.isActive);
    return {
      id: r.id,
      foodItem: foodItemRef(r.foodItem),
      active: r.active,
      activeVersion: v
        ? {
            id: v.id,
            versionNo: v.versionNo,
            batchQty: s(v.batchQty),
            batchUnit: v.batchUnit.symbol,
            expectedOutput: s(v.expectedOutput),
            lineCount: v._count.lines,
          }
        : null,
      versionCount: r.versions.length,
      updatedAt: r.updatedAt.toISOString(),
    };
  });
  return { data, meta: pageMeta(q.page, q.limit, total) };
};

export const getRecipe = async (id: string, auth: AuthContext, versionId?: string) => {
  const c = db();
  const r = await c.recipe.findUnique({ where: { id }, include: recipeInclude });
  if (!r) throw AppError.notFound('Recipe');
  const wanted = versionId ?? r.versions.find((v) => v.isActive)?.id ?? r.versions[0]?.id;
  const v = await c.recipeVersion.findFirst({
    where: { id: wanted, recipeId: id },
    include: versionInclude,
  });
  if (!v) throw AppError.notFound('Recipe version');
  const used = await usage(
    c,
    r.versions.map((x) => x.id),
  );
  const people = await peopleById(
    c,
    r.versions.map((x) => x.createdById),
  );
  const store = await resolveStore(c, auth);
  const dto: RecipeDto = {
    id: r.id,
    foodItem: foodItemRef(r.foodItem),
    active: r.active,
    versions: r.versions.map((x) => ({
      id: x.id,
      versionNo: x.versionNo,
      isActive: x.isActive,
      usedBy: used.get(x.id) ?? 0,
      createdBy: personOf(people, x.createdById)!,
      createdAt: x.createdAt.toISOString(),
    })),
    version: await toVersionDto(c, v, used.get(v.id) ?? 0),
    estimate: toEstimateDto(await estimateVersion(c, v, store.id)),
  };
  return dto;
};

// ───────────────────────── changes ─────────────────────────

const auditView = async (c: Db, recipeId: string) => {
  const v = await c.recipeVersion.findFirst({
    where: { recipeId, isActive: true },
    include: versionInclude,
  });
  return v ? toVersionDto(c, v, 0) : null;
};

/** FR-RCP-01..03, 06: a new recipe for a food item, saved as version 1. */
export const createRecipe = async (raw: RecipeInput, auth: AuthContext, meta: AuditMeta) => {
  const input = recipeInputSchema.parse(raw);
  const id = await db().$transaction(async (tx) => {
    const item = await loadFoodItem(tx, input.foodItemId);
    if (item.recipe)
      throw AppError.conflict(
        `${item.name} already has a recipe. Edit that one instead.`,
        'HAS_RECIPE',
      );
    const built = await buildVersion(tx, input);
    await assertNoCycle(tx, item.id, built.preparedIds);
    const recipe = await tx.recipe.create({
      data: {
        foodItemId: item.id,
        createdById: auth.userId,
        versions: {
          create: {
            versionNo: 1,
            isActive: true,
            batchQty: built.batchQty,
            batchUnitId: built.batchUnitId,
            expectedOutput: built.expectedOutput,
            note: built.note,
            createdById: auth.userId,
            lines: { create: built.lines },
            extraCosts: { create: built.extraCosts },
          },
        },
      },
    });
    await writeAudit(tx, meta, {
      action: 'create',
      entity: 'recipe',
      entityId: recipe.id,
      newValue: { foodItem: item.code, version: await auditView(tx, recipe.id) },
    });
    return recipe.id;
  });
  return getRecipe(id, auth);
};

/**
 * FR-RCP-04: editing a recipe whose active version has been used by any production creates the
 * next version (and makes it active); an unused version is changed in place.
 */
export const updateRecipe = async (
  id: string,
  raw: RecipeInput,
  auth: AuthContext,
  meta: AuditMeta,
) => {
  const input = recipeInputSchema.parse(raw);
  const outcome = await db().$transaction(async (tx) => {
    const r = await tx.recipe.findUnique({ where: { id }, include: { versions: true } });
    if (!r) throw AppError.notFound('Recipe');
    if (input.foodItemId !== r.foodItemId)
      throw AppError.badRequest(
        'A recipe cannot be moved to another item. Copy it instead.',
        'ITEM_CHANGED',
      );
    const built = await buildVersion(tx, input);
    await assertNoCycle(tx, r.foodItemId, built.preparedIds);
    const current = r.versions.find((v) => v.isActive);
    const before = await auditView(tx, id);
    const used = current ? ((await usage(tx, [current.id])).get(current.id) ?? 0) : 0;
    const data = {
      batchQty: built.batchQty,
      batchUnitId: built.batchUnitId,
      expectedOutput: built.expectedOutput,
      note: built.note,
    };
    let newVersion = false;
    if (current && used === 0) {
      await tx.recipeLine.deleteMany({ where: { versionId: current.id } });
      await tx.recipeExtraCost.deleteMany({ where: { versionId: current.id } });
      await tx.recipeVersion.update({
        where: { id: current.id },
        data: {
          ...data,
          lines: { create: built.lines },
          extraCosts: { create: built.extraCosts },
        },
      });
    } else {
      newVersion = true;
      await tx.recipeVersion.updateMany({ where: { recipeId: id }, data: { isActive: false } });
      await tx.recipeVersion.create({
        data: {
          ...data,
          recipeId: id,
          versionNo: Math.max(0, ...r.versions.map((v) => v.versionNo)) + 1,
          isActive: true,
          createdById: auth.userId,
          lines: { create: built.lines },
          extraCosts: { create: built.extraCosts },
        },
      });
    }
    await tx.recipe.update({ where: { id }, data: { updatedAt: new Date() } });
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'recipe',
      entityId: id,
      oldValue: before,
      newValue: { newVersion, version: await auditView(tx, id) },
    });
    return newVersion;
  });
  return { recipe: await getRecipe(id, auth), newVersion: outcome };
};

/** FR-RCP-04: only one version is active; the Admin or Manager can go back to an older one. */
export const activateVersion = async (
  id: string,
  versionId: string,
  auth: AuthContext,
  meta: AuditMeta,
) => {
  await db().$transaction(async (tx) => {
    const v = await tx.recipeVersion.findFirst({
      where: { id: versionId, recipeId: id },
      include: { lines: { select: { foodItemId: true } }, recipe: true },
    });
    if (!v) throw AppError.notFound('Recipe version');
    if (v.isActive) return;
    await assertNoCycle(
      tx,
      v.recipe.foodItemId,
      v.lines.map((l) => l.foodItemId).filter((x): x is string => !!x),
    );
    await tx.recipeVersion.updateMany({ where: { recipeId: id }, data: { isActive: false } });
    await tx.recipeVersion.update({ where: { id: versionId }, data: { isActive: true } });
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'recipe',
      entityId: id,
      newValue: { activeVersion: v.versionNo },
    });
  });
  return getRecipe(id, auth);
};

/** FR-SET-13 style: a recipe is switched off, never deleted. Off recipes cannot be produced. */
export const setRecipeActive = async (
  id: string,
  active: boolean,
  auth: AuthContext,
  meta: AuditMeta,
) => {
  await db().$transaction(async (tx) => {
    const r = await tx.recipe.findUnique({ where: { id } });
    if (!r) throw AppError.notFound('Recipe');
    if (r.active === active) return;
    if (active) {
      const v = await tx.recipeVersion.findFirst({
        where: { recipeId: id, isActive: true },
        include: { lines: { select: { foodItemId: true } } },
      });
      await assertNoCycle(
        tx,
        r.foodItemId,
        (v?.lines ?? []).map((l) => l.foodItemId).filter((x): x is string => !!x),
      );
    }
    await tx.recipe.update({ where: { id }, data: { active } });
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'recipe',
      entityId: id,
      oldValue: { active: r.active },
      newValue: { active },
    });
  });
  return getRecipe(id, auth);
};

/** FR-RCP-07: a copy of the active version becomes version 1 of another item's recipe. */
export const copyRecipe = async (
  id: string,
  raw: RecipeCopyInput,
  auth: AuthContext,
  meta: AuditMeta,
) => {
  const { foodItemId } = recipeCopySchema.parse(raw);
  const newId = await db().$transaction(async (tx) => {
    const v = await tx.recipeVersion.findFirst({
      where: { recipeId: id, isActive: true },
      include: versionInclude,
    });
    if (!v) throw AppError.notFound('Recipe');
    const target = await loadFoodItem(tx, foodItemId);
    if (target.recipe) throw AppError.conflict(`${target.name} already has a recipe`, 'HAS_RECIPE');
    if (v.lines.some((l) => l.foodItemId === target.id))
      throw AppError.badRequest(`${target.name} is an ingredient of this recipe`, 'RECIPE_CYCLE');
    const preparedIds = v.lines.map((l) => l.foodItemId).filter((x): x is string => !!x);
    await assertNoCycle(tx, target.id, preparedIds);
    const recipe = await tx.recipe.create({
      data: {
        foodItemId: target.id,
        createdById: auth.userId,
        versions: {
          create: {
            versionNo: 1,
            isActive: true,
            batchQty: v.batchQty,
            batchUnitId: v.batchUnitId,
            expectedOutput: v.expectedOutput,
            note: v.note,
            createdById: auth.userId,
            lines: {
              create: v.lines.map((l) => ({
                lineNo: l.lineNo,
                ingredientType: l.ingredientType,
                materialId: l.materialId,
                foodItemId: l.foodItemId,
                qty: l.qty,
                unitId: l.unitId,
                baseQty: l.baseQty,
                fromOilBatch: l.fromOilBatch,
              })),
            },
            extraCosts: {
              create: v.extraCosts.map((x) => ({
                extraCostTypeId: x.extraCostTypeId,
                value: x.value,
              })),
            },
          },
        },
      },
    });
    await writeAudit(tx, meta, {
      action: 'create',
      entity: 'recipe',
      entityId: recipe.id,
      newValue: { copiedFrom: id, foodItem: target.code },
    });
    return recipe.id;
  });
  return getRecipe(newId, auth);
};
