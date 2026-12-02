import { z } from 'zod';
import { isoDateSchema, paginationQuerySchema } from './common';
import type { ChargeMethod } from './domain';
import { decimalString } from './master';
import { positiveDecimal, type PersonRef } from './purchases';
import type { CostStatus, RecordStatus } from './status';

const text = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max).nullable().optional(),
  );

// ───────────────────────── Recipes (FR-RCP) ─────────────────────────

/** FR-RCP-01: a recipe line uses a raw material or a prepared food item. */
export const INGREDIENT_TYPES = ['material', 'item'] as const;
export type IngredientType = (typeof INGREDIENT_TYPES)[number];

export const recipeLineInputSchema = z.object({
  ingredientType: z.enum(INGREDIENT_TYPES),
  ingredientId: z.uuid('Pick an ingredient'),
  qty: positiveDecimal(3, 'Quantity'),
  unitId: z.uuid('Pick a unit'),
  /** FR-RCP-02: taken from an open oil batch (reusable material) instead of fresh stock. */
  fromOilBatch: z.boolean().default(false),
});

export const extraCostInputSchema = z.object({
  extraCostTypeId: z.uuid('Pick a cost'),
  /** ৳ per batch or percent of material cost, depending on the cost type (BR-07). */
  value: decimalString(4, 'Value'),
});

const noDuplicates = <T>(
  list: T[],
  key: (x: T) => string,
  path: string,
  field: string,
  message: string,
  ctx: z.RefinementCtx,
) => {
  const keys = list.map(key);
  keys.forEach((k, i) => {
    if (keys.indexOf(k) !== i) ctx.addIssue({ code: 'custom', path: [path, i, field], message });
  });
};

/** FR-RCP-01..03: a recipe with its batch size, expected output, ingredients and default extra costs. */
export const recipeInputSchema = z
  .object({
    foodItemId: z.uuid('Pick a food item'),
    batchQty: positiveDecimal(3, 'Batch size'),
    batchUnitId: z.uuid('Pick a unit'),
    /** In the food item's own unit (e.g. 40 pcs). */
    expectedOutput: positiveDecimal(3, 'Expected output'),
    note: text(500),
    lines: z.array(recipeLineInputSchema).min(1, 'Add at least one ingredient').max(100),
    extraCosts: z.array(extraCostInputSchema).max(20).default([]),
  })
  .superRefine((v, ctx) => {
    noDuplicates(
      v.lines,
      (l) => `${l.ingredientType}:${l.ingredientId}`,
      'lines',
      'ingredientId',
      'This ingredient is already listed',
      ctx,
    );
    noDuplicates(
      v.extraCosts,
      (c) => c.extraCostTypeId,
      'extraCosts',
      'extraCostTypeId',
      'This cost is already listed',
      ctx,
    );
    v.lines.forEach((l, i) => {
      if (l.fromOilBatch && l.ingredientType !== 'material')
        ctx.addIssue({
          code: 'custom',
          path: ['lines', i, 'fromOilBatch'],
          message: 'Only a reusable material can come from an oil batch',
        });
      if (l.ingredientType === 'item' && l.ingredientId === v.foodItemId)
        ctx.addIssue({
          code: 'custom',
          path: ['lines', i, 'ingredientId'],
          message: 'A recipe cannot use its own item',
        });
    });
  });
export type RecipeInput = z.input<typeof recipeInputSchema>;

/** FR-RCP-07: copy a recipe to another food item. */
export const recipeCopySchema = z.object({ foodItemId: z.uuid('Pick a food item') });
export type RecipeCopyInput = z.input<typeof recipeCopySchema>;

export const recipeListQuerySchema = paginationQuerySchema.extend({
  active: z.enum(['true', 'false']).optional(),
  sectionId: z.uuid().optional(),
});
export type RecipeListQuery = z.input<typeof recipeListQuerySchema>;

export interface FoodItemRef {
  id: string;
  code: string;
  name: string;
  unit: string;
  section: { id: string; name: string };
  isPrepared: boolean;
}

export interface IngredientRef {
  id: string;
  code: string;
  name: string;
  /** The ingredient's base unit symbol (materials) or item unit (prepared items). */
  unit: string;
  isReusable: boolean;
}

export interface RecipeLineDto {
  id: string;
  lineNo: number;
  ingredientType: IngredientType;
  ingredient: IngredientRef;
  qty: string;
  unit: { id: string; symbol: string };
  /** Quantity per batch in the ingredient's base unit (BR-01). */
  baseQty: string;
  fromOilBatch: boolean;
}

export interface RecipeExtraCostDto {
  extraCostType: { id: string; name: string; chargeMethod: ChargeMethod };
  value: string;
}

export interface RecipeVersionDto {
  id: string;
  versionNo: number;
  isActive: boolean;
  batchQty: string;
  batchUnit: { id: string; symbol: string };
  expectedOutput: string;
  note: string | null;
  lines: RecipeLineDto[];
  extraCosts: RecipeExtraCostDto[];
  /** Productions that used this version; a used version is never changed (FR-RCP-04). */
  usedBy: number;
  createdBy: PersonRef;
  createdAt: string;
}

/** FR-RCP-05: estimated cost from current FIFO lot costs. */
export interface RecipeEstimateDto {
  lines: {
    lineId: string;
    qty: string;
    cost: string;
    /** fifo = covered by stock; partial = part priced at the latest cost; standard = no stock, usual price; none = no price. */
    basis: 'fifo' | 'partial' | 'standard' | 'none';
  }[];
  materialCost: string;
  preparedItemCost: string;
  /** Oil-batch lines, priced at today's store cost; the real share comes when the batch closes. */
  oilCost: string;
  extraCost: string;
  totalPerBatch: string;
  perUnit: string;
}

export interface RecipeSummaryDto {
  id: string;
  foodItem: FoodItemRef;
  active: boolean;
  activeVersion: {
    id: string;
    versionNo: number;
    batchQty: string;
    batchUnit: string;
    expectedOutput: string;
    lineCount: number;
  } | null;
  versionCount: number;
  updatedAt: string;
}

export interface RecipeDto {
  id: string;
  foodItem: FoodItemRef;
  active: boolean;
  versions: {
    id: string;
    versionNo: number;
    isActive: boolean;
    usedBy: number;
    createdBy: PersonRef;
    createdAt: string;
  }[];
  /** The version asked for, or the active one. */
  version: RecipeVersionDto;
  estimate: RecipeEstimateDto;
}

// ───────────────────────── Production (FR-PRD) ─────────────────────────

export const productionLineInputSchema = z.object({
  recipeLineId: z.uuid(),
  /** Actual quantity in the ingredient's base unit (FR-PRD-03). */
  actualQty: decimalString(3, 'Quantity'),
  varianceReason: text(300),
});

/**
 * FR-PRD-01..06: a production. Ingredients come from the recipe version; staff send the actual
 * quantities. Leaving `extraCosts` out uses the recipe's defaults.
 */
export const productionInputSchema = z.object({
  date: isoDateSchema,
  foodItemId: z.uuid('Pick a food item'),
  recipeVersionId: z.uuid().optional(),
  /** FR-PRD-05: the open oil batch that oil-batch lines come from. */
  oilBatchId: z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional()),
  batches: positiveDecimal(3, 'Number of batches'),
  actualOutput: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    decimalString(3, 'Actual output').nullable(),
  ),
  note: text(500),
  lines: z.array(productionLineInputSchema).max(100).default([]),
  extraCosts: z.array(extraCostInputSchema).max(20).optional(),
});
export type ProductionInput = z.input<typeof productionInputSchema>;

export const PRODUCTION_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'rejected',
  'reversed',
] as const;

export const productionListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(PRODUCTION_STATUSES).optional(),
  foodItemId: z.uuid().optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});
export type ProductionListQuery = z.input<typeof productionListQuerySchema>;

/** FR-PRD-09: one ingredient that is short when a production is approved. */
export interface ShortageDto {
  ingredientType: IngredientType;
  id: string;
  code: string;
  name: string;
  unit: string;
  needed: string;
  available: string;
}

export interface ProductionSummaryDto {
  id: string;
  number: string;
  date: string;
  kitchen: { id: string; name: string };
  foodItem: FoodItemRef;
  batches: string;
  plannedOutput: string;
  actualOutput: string | null;
  yieldPct: string | null;
  status: RecordStatus;
  costStatus: CostStatus | null;
  totalCost: string | null;
  unitCost: string | null;
  createdBy: PersonRef;
  createdAt: string;
}

export interface ProductionLineDto {
  id: string;
  lineNo: number;
  recipeLineId: string | null;
  ingredientType: IngredientType;
  ingredient: IngredientRef;
  fromOilBatch: boolean;
  plannedQty: string;
  actualQty: string;
  /** (actual − planned) ÷ planned × 100, or null when planned is zero. */
  variancePct: string | null;
  varianceReason: string | null;
  /** Set on approval: FIFO cost of what was used (less anything returned). */
  cost: string | null;
  /** FR-LFT-05: quantity returned to store stock after approval. */
  returnedQty: string;
  lots: { lotNo: string; qty: string; unitCost: string }[];
}

export interface ProductionDto extends ProductionSummaryDto {
  section: { id: string; name: string };
  recipe: { id: string; versionId: string; versionNo: number; expectedOutput: string };
  oilBatch: { id: string; number: string; status: string } | null;
  note: string | null;
  lines: ProductionLineDto[];
  extraCosts: {
    id: string;
    extraCostType: { id: string; name: string };
    method: ChargeMethod;
    value: string;
    amount: string | null;
  }[];
  /** FR-CST-05: the recipe's estimated cost at approval, and actual minus that. */
  estimatedCost: string | null;
  costVariance: string | null;
  /** FR-CST-01, set on approval. */
  costs: {
    materialCost: string;
    preparedItemCost: string;
    oilCost: string;
    extraCost: string;
    totalCost: string;
    unitCost: string;
  } | null;
  outputLot: { id: string; lotNo: string; qtyIn: string; qtyRemaining: string } | null;
  submittedAt: string | null;
  approvedBy: PersonRef | null;
  approvedAt: string | null;
  rejectedBy: PersonRef | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  reversedBy: PersonRef | null;
  reversedAt: string | null;
  reversalReason: string | null;
  updatedAt: string;
}

/** Read-only lookups for the production screen; kitchen staff have no master-data access. */
export interface ProductionOptionsDto {
  items: (FoodItemRef & {
    recipe: {
      id: string;
      versionId: string;
      versionNo: number;
      batchQty: string;
      batchUnit: string;
      expectedOutput: string;
      lines: {
        id: string;
        ingredientType: IngredientType;
        ingredient: IngredientRef;
        perBatchQty: string;
        fromOilBatch: boolean;
      }[];
      extraCosts: { extraCostTypeId: string; value: string }[];
    };
  })[];
  extraCostTypes: {
    id: string;
    name: string;
    chargeMethod: ChargeMethod;
    defaultValue: string;
    sectionIds: string[];
  }[];
  /** FR-PRD-05: open oil batches of the user's kitchen. */
  oilBatches: { id: string; number: string; materialId: string; date: string }[];
  /** FR-PRD-03 */
  varianceReasonPct: number;
}

// ───────────────────────── Finished food stock (FR-FGS) ─────────────────────────

export const finishedStockQuerySchema = paginationQuerySchema.extend({
  sectionId: z.uuid().optional(),
  alert: z.enum(['low', 'out', 'any']).optional(),
});
export type FinishedStockQuery = z.input<typeof finishedStockQuerySchema>;

/** FR-FGS-01 */
export interface FinishedStockRow {
  item: FoodItemRef & { lowStockLimit: string | null };
  qty: string;
  value: string;
  avgCost: string | null;
  openLots: number;
  alert: 'low' | 'out' | null;
}

export interface FinishedLotDto {
  id: string;
  lotNo: string;
  source: string;
  production: { id: string; number: string } | null;
  producedDate: string;
  qtyIn: string;
  qtyRemaining: string;
  unitCost: string;
  value: string;
}

/** FR-FGS-04: one food item on one day (quantity and value). */
export interface FinishedDailySheetRow {
  item: { id: string; code: string; name: string; unit: string };
  opening: { qty: string; value: string };
  produced: { qty: string; value: string };
  sold: { qty: string; value: string };
  usedAsIngredient: { qty: string; value: string };
  converted: { qty: string; value: string };
  staffMeal: { qty: string; value: string };
  wasted: { qty: string; value: string };
  closing: { qty: string; value: string };
}
