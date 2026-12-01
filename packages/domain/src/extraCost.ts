import type { ChargeMethod } from '@jb/contracts';
import { allocateByWeights } from './allocation';
import { dec, type Dec, type DecimalInput } from './decimal';
import { DomainError } from './errors';

export interface ExtraCostInput {
  method: Exclude<ChargeMethod, 'monthly_spread'>;
  /** Amount per batch (৳) or percent, depending on the method. */
  value: DecimalInput;
  batches: DecimalInput;
  materialCost: DecimalInput;
}

/** BR-07: fixed per batch = amount × batches; percent = % × material cost. */
export const extraCost = ({ method, value, batches, materialCost }: ExtraCostInput): Dec => {
  if (dec(value).isNegative())
    throw new DomainError('INVALID_INPUT', 'Extra cost value cannot be negative');
  return method === 'fixed_per_batch'
    ? dec(value).times(batches)
    : dec(value).dividedBy(100).times(materialCost);
};

export interface MonthlySpreadTarget {
  productionId: string;
  materialCost: DecimalInput;
}

/**
 * BR-08 / FR-CST-03: spreads a monthly amount over the month's approved productions in the section,
 * in proportion to material cost. Returns [] when there are no productions to carry it.
 */
export const spreadMonthly = (
  monthlyAmount: DecimalInput,
  productions: readonly MonthlySpreadTarget[],
): Array<{ productionId: string; amount: Dec }> => {
  if (productions.length === 0) return [];
  const weights = productions.map((p) => dec(p.materialCost));
  const total = weights.reduce((a, b) => a.plus(b), dec(0));
  // If every production has zero material cost, spread evenly.
  const shares = allocateByWeights(
    monthlyAmount,
    total.isZero() ? productions.map(() => 1) : weights,
  );
  return productions.map((p, i) => ({ productionId: p.productionId, amount: shares[i] ?? dec(0) }));
};
