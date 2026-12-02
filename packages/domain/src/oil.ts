import type { OilRemainingAction, OilSplitMethod } from '@jb/contracts';
import { allocateByWeights } from './allocation';
import { D, dec, type Dec, type DecimalInput } from './decimal';
import { DomainError } from './errors';

export interface OilIssue {
  /** Quantity in base unit (kg or L). */
  qty: DecimalInput;
  /** Total FIFO cost of this issue (opening issue, top-up, or carried-in oil). */
  cost: DecimalInput;
}

export interface OilBatchCloseInput {
  issues: readonly OilIssue[];
  remainingQty: DecimalInput;
  remainingAction: OilRemainingAction;
}

export interface OilBatchCloseResult {
  issuedQty: Dec;
  issuedCost: Dec;
  /** Average cost per base unit across all issues. */
  avgUnitCost: Dec;
  /** Value of leftover oil leaving the batch (carried forward or returned); 0 when discarded. */
  remainingValue: Dec;
  /** B = issued cost − value carried forward or returned. Discarded oil stays in B (SRS 5.4). */
  netCost: Dec;
  /** BR-05: oil carried forward keeps its cost per unit in the next batch. */
  carryForward: { qty: Dec; unitCost: Dec } | null;
  /** Leftover returned to store stock at batch cost. */
  returnToStock: { qty: Dec; unitCost: Dec } | null;
  /** Quantity thrown away; needs Manager approval (FR-OIL-04). */
  discardedQty: Dec;
}

/** FR-OIL-04/05, SRS 5.4: works out an oil batch's net cost when it closes. */
export const closeOilBatch = (input: OilBatchCloseInput): OilBatchCloseResult => {
  if (input.issues.length === 0) {
    throw new DomainError('INVALID_INPUT', 'An oil batch needs at least one issue');
  }
  const issuedQty = input.issues.reduce((s, i) => s.plus(i.qty), new D(0));
  const issuedCost = input.issues.reduce((s, i) => s.plus(i.cost), new D(0));
  if (issuedQty.lte(0))
    throw new DomainError('INVALID_INPUT', 'Issued oil quantity must be greater than zero');

  const remaining = dec(input.remainingQty);
  if (remaining.isNegative() || remaining.gt(issuedQty)) {
    throw new DomainError(
      'INVALID_INPUT',
      'Remaining oil must be between zero and the quantity issued',
      {
        remaining: remaining.toString(),
        issued: issuedQty.toString(),
      },
    );
  }

  const avgUnitCost = issuedCost.dividedBy(issuedQty);
  const leaving = input.remainingAction !== 'discard' && remaining.gt(0);
  const remainingValue = leaving ? remaining.times(avgUnitCost) : new D(0);
  const leftover = { qty: remaining, unitCost: avgUnitCost };

  return {
    issuedQty,
    issuedCost,
    avgUnitCost,
    remainingValue,
    netCost: issuedCost.minus(remainingValue),
    carryForward: leaving && input.remainingAction === 'carry_forward' ? leftover : null,
    returnToStock: leaving && input.remainingAction === 'return_to_stock' ? leftover : null,
    discardedQty: input.remainingAction === 'discard' ? remaining : new D(0),
  };
};

export interface OilBatchLinkInput {
  productionId: string;
  /** Needed for `output_weight`: the production's actual output. */
  actualOutput?: DecimalInput;
  /** Needed for `output_weight`: the food item's weight per unit in kg (FR-SET-07). */
  weightPerUnitKg?: DecimalInput;
  /** Needed for `staff_estimate`: share in percent; all shares must total 100. */
  sharePct?: DecimalInput;
}

export interface OilAllocation {
  productionId: string;
  /** Output weight (kg) or staff share (%) used as the allocation weight. */
  basis: Dec;
  allocatedCost: Dec;
}

/**
 * SRS 5.4 / FR-OIL-05/06: splits an oil batch's net cost B across the linked productions,
 * by output weight or by staff estimate. Rounding goes to the last production (BR-06).
 */
export const allocateOilBatch = (
  netCost: DecimalInput,
  links: readonly OilBatchLinkInput[],
  method: OilSplitMethod,
): OilAllocation[] => {
  if (links.length === 0) return [];

  let basis: Dec[];
  if (method === 'staff_estimate') {
    basis = links.map((l) => dec(l.sharePct ?? 0));
    const total = basis.reduce((a, b) => a.plus(b), new D(0));
    if (!total.eq(100)) {
      throw new DomainError(
        'SHARES_NOT_100',
        `Staff estimate shares total ${total.toString()}%, not 100%`,
        {
          total: total.toString(),
        },
      );
    }
  } else {
    basis = links.map((l) => {
      if (l.actualOutput === undefined || l.weightPerUnitKg === undefined) {
        throw new DomainError(
          'INVALID_INPUT',
          `Production ${l.productionId} needs output and weight per unit`,
        );
      }
      return dec(l.actualOutput).times(l.weightPerUnitKg);
    });
  }

  const shares = allocateByWeights(netCost, basis);
  return links.map((l, i) => ({
    productionId: l.productionId,
    basis: basis[i] ?? new D(0),
    allocatedCost: shares[i] ?? new D(0),
  }));
};

/**
 * SRS 5.4 "by amount of food made": the output in kg, so different items can be compared. Items
 * measured by weight convert with their unit; items counted in pieces need a weight per unit.
 * Returns null when the weight cannot be known.
 */
export const outputWeightKg = (
  actualOutput: DecimalInput,
  unit: { dimension: string; factor: DecimalInput },
  weightPerUnitKg: DecimalInput | null | undefined,
): Dec | null => {
  if (weightPerUnitKg !== null && weightPerUnitKg !== undefined && dec(weightPerUnitKg).gt(0))
    return dec(actualOutput).times(weightPerUnitKg);
  if (unit.dimension === 'weight') return dec(actualOutput).times(unit.factor);
  return null;
};
