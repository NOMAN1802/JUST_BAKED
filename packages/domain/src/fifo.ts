import { D, dec, type Dec, type DecimalInput } from './decimal';
import { DomainError } from './errors';

/** A stock lot (raw material) or finished lot (food item) with what is left in it. */
export interface Lot {
  id: string;
  lotNo: string;
  /** ISO date or date-time; the lot's purchase or production date. */
  receivedDate: string;
  qtyRemaining: DecimalInput;
  unitCost: DecimalInput;
}

export interface LotAllocation {
  lotId: string;
  lotNo: string;
  qty: Dec;
  unitCost: Dec;
  cost: Dec;
}

export interface FifoResult {
  allocations: LotAllocation[];
  /** Quantity actually taken from lots. */
  consumedQty: Dec;
  /** Unrounded cost of what was taken (BR-14: round only at storage). */
  totalCost: Dec;
  /** Quantity that could not be covered; non-zero only with `allowShortage`. */
  shortageQty: Dec;
  /** Every input lot with its new remaining quantity, oldest first. */
  lotsAfter: Array<{ id: string; lotNo: string; qtyRemaining: Dec }>;
}

export interface FifoOptions {
  /** FR-SAL-07: sales imports may exceed stock; the shortage is returned for flagging. */
  allowShortage?: boolean;
}

/** BR-03 order: oldest received date first, then lot number. */
export const sortLotsFifo = <T extends Pick<Lot, 'receivedDate' | 'lotNo'>>(
  lots: readonly T[],
): T[] =>
  [...lots].sort(
    (a, b) =>
      new Date(a.receivedDate).getTime() - new Date(b.receivedDate).getTime() ||
      a.lotNo.localeCompare(b.lotNo, 'en', { numeric: true }),
  );

/** Sum of what is left across lots. */
export const availableQty = (lots: readonly Pick<Lot, 'qtyRemaining'>[]): Dec =>
  lots.reduce((sum, l) => sum.plus(l.qtyRemaining), new D(0));

/**
 * Takes `qty` from the oldest lots first, moving to the next lot when one runs out (BR-03).
 * Throws INSUFFICIENT_STOCK when stock is short (FR-STK-07, BR-12) unless `allowShortage` is set.
 */
export const consumeFifo = (
  lots: readonly Lot[],
  qty: DecimalInput,
  options: FifoOptions = {},
): FifoResult => {
  const requested = dec(qty);
  if (requested.lte(0)) {
    throw new DomainError('INVALID_INPUT', 'Quantity to consume must be greater than zero');
  }

  const ordered = sortLotsFifo(lots);
  const available = availableQty(ordered);
  if (available.lt(requested) && !options.allowShortage) {
    throw new DomainError('INSUFFICIENT_STOCK', `Only ${available.toString()} available`, {
      requested: requested.toString(),
      available: available.toString(),
    });
  }

  let toTake = requested;
  const allocations: LotAllocation[] = [];
  const lotsAfter = ordered.map((lot) => {
    const remaining = dec(lot.qtyRemaining);
    if (toTake.lte(0) || remaining.lte(0)) {
      return { id: lot.id, lotNo: lot.lotNo, qtyRemaining: remaining };
    }
    const take = D.min(remaining, toTake);
    const unitCost = dec(lot.unitCost);
    allocations.push({
      lotId: lot.id,
      lotNo: lot.lotNo,
      qty: take,
      unitCost,
      cost: take.times(unitCost),
    });
    toTake = toTake.minus(take);
    return { id: lot.id, lotNo: lot.lotNo, qtyRemaining: remaining.minus(take) };
  });

  const consumedQty = allocations.reduce((s, a) => s.plus(a.qty), new D(0));
  const totalCost = allocations.reduce((s, a) => s.plus(a.cost), new D(0));
  return { allocations, consumedQty, totalCost, shortageQty: toTake, lotsAfter };
};

export interface FifoEstimate {
  cost: Dec;
  /** fifo: all from lots; partial: the rest priced at the fallback; standard: no lots, fallback only; none: no price. */
  basis: 'fifo' | 'partial' | 'standard' | 'none';
}

/**
 * FR-RCP-05: what `qty` would cost if taken FIFO from the current lots, without changing them.
 * Quantity the lots cannot cover is priced at `fallbackUnitCost` (latest or usual price).
 */
export const estimateFifoCost = (
  lots: readonly Lot[],
  qty: DecimalInput,
  fallbackUnitCost: DecimalInput | null,
): FifoEstimate => {
  const q = dec(qty);
  if (q.lte(0)) return { cost: new D(0), basis: 'fifo' };
  const taken = consumeFifo(lots, q, { allowShortage: true });
  if (taken.shortageQty.isZero()) return { cost: taken.totalCost, basis: 'fifo' };
  const fallback = fallbackUnitCost === null ? null : dec(fallbackUnitCost);
  if (!fallback || fallback.lte(0)) {
    return { cost: taken.totalCost, basis: taken.consumedQty.isZero() ? 'none' : 'partial' };
  }
  return {
    cost: taken.totalCost.plus(taken.shortageQty.times(fallback)),
    basis: taken.consumedQty.isZero() ? 'standard' : 'partial',
  };
};
