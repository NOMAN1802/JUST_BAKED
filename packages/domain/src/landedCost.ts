import { allocateByWeights } from './allocation';
import { D, dec, type Dec, type DecimalInput } from './decimal';
import { DomainError } from './errors';

export interface PurchaseLineInput {
  qty: DecimalInput;
  unitPrice: DecimalInput;
}

export interface LandedLine {
  lineValue: Dec;
  /** This line's share of the purchase's extra charges, rounded to money (sums to the charges exactly). */
  chargeShare: Dec;
  landedValue: Dec;
  /** Unrounded landed unit cost; the stock lot takes this cost (FR-PUR-04). */
  landedUnitCost: Dec;
}

/**
 * SRS 5.2 / FR-PUR-02: spreads extra charges (transport, labour) over purchase lines in proportion
 * to line value: landed unit cost_i = p_i × (1 + C / Σ q_j p_j).
 */
export const landedCosts = (
  lines: readonly PurchaseLineInput[],
  extraCharges: DecimalInput = 0,
): LandedLine[] => {
  if (lines.some((l) => dec(l.qty).lte(0))) {
    throw new DomainError(
      'INVALID_INPUT',
      'Every purchase line needs a quantity greater than zero',
    );
  }
  if (lines.some((l) => dec(l.unitPrice).isNegative())) {
    throw new DomainError('INVALID_INPUT', 'Unit price cannot be negative');
  }
  const charges = dec(extraCharges);
  if (charges.isNegative()) {
    throw new DomainError('INVALID_INPUT', 'Extra charges cannot be negative');
  }

  const values = lines.map((l) => dec(l.qty).times(l.unitPrice));
  const totalValue = values.reduce((a, b) => a.plus(b), new D(0));

  let shares: Dec[];
  if (charges.isZero()) {
    shares = values.map(() => new D(0));
  } else if (totalValue.isZero()) {
    // Free goods with a transport charge: spread by quantity instead.
    shares = allocateByWeights(
      charges,
      lines.map((l) => l.qty),
    );
  } else {
    shares = allocateByWeights(charges, values);
  }

  return lines.map((line, i) => {
    const lineValue = values[i] ?? new D(0);
    const chargeShare = shares[i] ?? new D(0);
    const landedValue = lineValue.plus(chargeShare);
    return { lineValue, chargeShare, landedValue, landedUnitCost: landedValue.dividedBy(line.qty) };
  });
};
