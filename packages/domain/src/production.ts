import { D, dec, type Dec, type DecimalInput } from './decimal';
import { DomainError } from './errors';
import { toBaseQty, type UnitDef } from './units';

export interface RecipeLineInput {
  ingredientId: string;
  qty: DecimalInput;
  unit: UnitDef;
}

export interface PlannedLine {
  ingredientId: string;
  /** Planned quantity in the ingredient's base unit. */
  plannedQty: Dec;
}

/** FR-PRD-02: planned quantity = recipe quantity × number of batches, in base units. */
export const plannedIngredients = (
  lines: readonly RecipeLineInput[],
  batches: DecimalInput,
): PlannedLine[] => {
  const b = dec(batches);
  if (b.lte(0))
    throw new DomainError('INVALID_INPUT', 'Number of batches must be greater than zero');
  return lines.map((l) => ({
    ingredientId: l.ingredientId,
    plannedQty: toBaseQty(l.qty, l.unit).times(b),
  }));
};

/** FR-PRD-03: true when actual differs from planned by more than `thresholdPct` (default 5%). */
export const needsVarianceReason = (
  plannedQty: DecimalInput,
  actualQty: DecimalInput,
  thresholdPct: DecimalInput = 5,
): boolean => {
  const planned = dec(plannedQty);
  const diff = dec(actualQty).minus(planned).abs();
  if (planned.isZero()) return !diff.isZero();
  return diff.dividedBy(planned).times(100).gt(thresholdPct);
};

export interface ProductionCostInput {
  materialCost: DecimalInput;
  preparedItemCost?: DecimalInput;
  oilCost?: DecimalInput;
  extraCost?: DecimalInput;
  actualOutput: DecimalInput;
  plannedOutput?: DecimalInput;
}

export interface ProductionCostResult {
  totalCost: Dec;
  /** Unrounded; yield loss raises it (BR-04). */
  unitCost: Dec;
  /** actual ÷ planned × 100, or null when planned output is not given (FR-PRD-04). */
  yieldPct: Dec | null;
}

/**
 * BR-04 / FR-CST-01: total = materials + prepared items + oil share + extra costs;
 * unit cost = total ÷ actual output.
 */
export const productionCost = (input: ProductionCostInput): ProductionCostResult => {
  const actual = dec(input.actualOutput);
  if (actual.lte(0)) {
    throw new DomainError(
      'ZERO_OUTPUT',
      'Actual output must be greater than zero to cost a production',
    );
  }
  const totalCost = [input.materialCost, input.preparedItemCost, input.oilCost, input.extraCost]
    .map((v) => dec(v ?? 0))
    .reduce((a, b) => a.plus(b), new D(0));

  const planned = input.plannedOutput === undefined ? null : dec(input.plannedOutput);
  const yieldPct = planned && planned.gt(0) ? actual.dividedBy(planned).times(100) : null;

  return { totalCost, unitCost: totalCost.dividedBy(actual), yieldPct };
};
