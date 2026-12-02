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

/** FR-PRD-03: (actual − planned) ÷ planned × 100; null when nothing was planned. */
export const variancePct = (plannedQty: DecimalInput, actualQty: DecimalInput): Dec | null => {
  const planned = dec(plannedQty);
  if (planned.isZero()) return null;
  return dec(actualQty).minus(planned).dividedBy(planned).times(100);
};

export interface IngredientNeed {
  /** Identifies the stock the need is taken from, e.g. `material:<id>` or `item:<id>`. */
  key: string;
  qty: DecimalInput;
}

export interface Shortage {
  key: string;
  needed: Dec;
  available: Dec;
}

/**
 * FR-PRD-09 / AT-04: totals what a production needs per stock key and lists every key where stock
 * is short. Nothing is consumed unless this list is empty.
 */
export const findShortages = (
  needs: readonly IngredientNeed[],
  available: Readonly<Record<string, DecimalInput>>,
): Shortage[] => {
  const totals = new Map<string, Dec>();
  for (const n of needs) {
    const q = dec(n.qty);
    if (q.isNegative()) throw new DomainError('INVALID_INPUT', 'Quantity cannot be negative');
    totals.set(n.key, (totals.get(n.key) ?? new D(0)).plus(q));
  }
  return [...totals.entries()]
    .map(([key, needed]) => ({ key, needed, available: dec(available[key] ?? 0) }))
    .filter((s) => s.needed.gt(s.available));
};

/** FR-LFT-06: a leftover entry worth more than the set amount waits for the Manager. */
export const leftoverNeedsApproval = (value: DecimalInput, limit: DecimalInput): boolean =>
  dec(limit).gte(0) && dec(value).gt(limit);
