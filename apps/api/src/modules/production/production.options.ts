import type { ProductionOptionsDto } from '@jb/contracts';
import type { Prisma } from '@jb/db';
import { db } from '../../lib/prisma';
import { getSetting } from '../../lib/settings';
import { foodItemRef, ingredientOf } from '../recipes/recipes.service';

const s = (v: { toFixed(): string }) => v.toFixed();

/**
 * Read-only lookups for the production screen: items with an active recipe, their active version
 * and the extra cost types (kitchen staff cannot read master data, FR-USR-04 / SRS 4.12).
 */
export const productionOptions = async (
  kitchenId: string | null,
): Promise<ProductionOptionsDto> => {
  const [versions, costTypes, pct, batches] = await Promise.all([
    db().recipeVersion.findMany({
      where: { isActive: true, recipe: { active: true, foodItem: { active: true } } },
      include: {
        recipe: { include: { foodItem: { include: { section: true, unit: true } } } },
        batchUnit: true,
        lines: {
          include: {
            material: { include: { baseUnit: true } },
            foodItem: { include: { unit: true } },
          },
          orderBy: { lineNo: 'asc' },
        },
        extraCosts: true,
      } satisfies Prisma.RecipeVersionInclude,
    }),
    db().extraCostType.findMany({
      where: { active: true, chargeMethod: { not: 'monthly_spread' } },
      include: { sections: true },
      orderBy: { name: 'asc' },
    }),
    getSetting('production.varianceReasonPct'),
    db().oilBatch.findMany({
      where: { status: 'open', ...(kitchenId ? { kitchenId } : {}) },
      orderBy: { date: 'asc' },
    }),
  ]);
  return {
    items: versions
      .map((v) => ({
        ...foodItemRef(v.recipe.foodItem),
        recipe: {
          id: v.recipeId,
          versionId: v.id,
          versionNo: v.versionNo,
          batchQty: s(v.batchQty),
          batchUnit: v.batchUnit.symbol,
          expectedOutput: s(v.expectedOutput),
          lines: v.lines.map((l) => ({
            id: l.id,
            ingredientType: l.ingredientType as 'material' | 'item',
            ingredient: ingredientOf(l),
            perBatchQty: s(l.baseQty),
            fromOilBatch: l.fromOilBatch,
          })),
          extraCosts: v.extraCosts.map((x) => ({
            extraCostTypeId: x.extraCostTypeId,
            value: s(x.value),
          })),
        },
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    extraCostTypes: costTypes.map((t) => ({
      id: t.id,
      name: t.name,
      chargeMethod: t.chargeMethod as 'fixed_per_batch',
      defaultValue: s(t.defaultValue),
      sectionIds: t.sections.map((x) => x.sectionId),
    })),
    oilBatches: batches.map((b) => ({
      id: b.id,
      number: b.number,
      materialId: b.materialId,
      date: b.date.toISOString().slice(0, 10),
    })),
    varianceReasonPct: Number(pct),
  };
};
