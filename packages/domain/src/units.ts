import type { UnitDimension } from '@jb/contracts';
import { dec, type Dec, type DecimalInput } from './decimal';
import { DomainError } from './errors';

export interface UnitDef {
  /** Optional, used only in error messages. */
  symbol?: string;
  dimension: UnitDimension;
  /** How many base units of its dimension one of this unit holds (kg = 1, g = 0.001, dozen = 12). */
  factor: DecimalInput;
}

export interface ConversionOptions {
  /**
   * BR-02: for a material bought by count but used by weight (e.g. eggs), how many kg (weight base)
   * one piece (count base) weighs. Set by the Admin per material.
   */
  countToWeightFactor?: DecimalInput | null;
}

/** BR-01: converts a quantity to its dimension's base unit. */
export const toBaseQty = (qty: DecimalInput, unit: UnitDef): Dec => dec(qty).times(unit.factor);

/**
 * Converts `qty` from one unit to another (BR-01, BR-02).
 * Conversion across dimensions is allowed only between count and weight, using the material's
 * count-to-weight factor.
 */
export const convertQty = (
  qty: DecimalInput,
  from: UnitDef,
  to: UnitDef,
  options: ConversionOptions = {},
): Dec => {
  const base = toBaseQty(qty, from);

  if (from.dimension === to.dimension) {
    return base.dividedBy(to.factor);
  }

  const pair = `${from.dimension}->${to.dimension}`;
  if (pair !== 'count->weight' && pair !== 'weight->count') {
    throw new DomainError(
      'UNIT_DIMENSION_MISMATCH',
      `Cannot convert ${from.symbol ?? from.dimension} to ${to.symbol ?? to.dimension}`,
      { from: from.dimension, to: to.dimension },
    );
  }

  const factor = options.countToWeightFactor;
  if (factor === undefined || factor === null || dec(factor).lte(0)) {
    throw new DomainError(
      'MISSING_CONVERSION_FACTOR',
      'This material needs a count-to-weight factor to convert between pieces and weight',
    );
  }

  const converted = pair === 'count->weight' ? base.times(factor) : base.dividedBy(factor);
  return converted.dividedBy(to.factor);
};
