import { D, dec, MONEY_DP, type Dec, type DecimalInput } from './decimal';
import { DomainError } from './errors';

/**
 * Splits `total` across items in proportion to `weights`.
 * Each share is rounded to `dp` decimals; the rounding difference goes to the last item, so the
 * shares always add up to `total` exactly (BR-06). Used for purchase charges, oil batches and
 * monthly extra costs.
 */
export const allocateByWeights = (
  total: DecimalInput,
  weights: readonly DecimalInput[],
  dp: number = MONEY_DP,
): Dec[] => {
  if (weights.length === 0) return [];
  const w = weights.map(dec);
  if (w.some((x) => x.isNegative())) {
    throw new DomainError('INVALID_INPUT', 'Allocation weights cannot be negative');
  }
  const sum = w.reduce((a, b) => a.plus(b), new D(0));
  if (sum.isZero()) {
    throw new DomainError('INVALID_INPUT', 'Allocation weights add up to zero');
  }

  const t = dec(total);
  const shares = w.map((x) => t.times(x).dividedBy(sum).toDecimalPlaces(dp));
  const allocated = shares.slice(0, -1).reduce((a, b) => a.plus(b), new D(0));
  shares[shares.length - 1] = t.minus(allocated);
  return shares;
};
