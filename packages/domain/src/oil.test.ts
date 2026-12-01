import { describe, expect, it } from 'vitest';
import { DomainError } from './errors';
import { allocateOilBatch, closeOilBatch } from './oil';

describe('closeOilBatch (FR-OIL-03/04/05, BR-05)', () => {
  it('includes top-ups and values carried oil at the batch average', () => {
    const r = closeOilBatch({
      issues: [
        { qty: 10, cost: 2000 },
        { qty: 5, cost: 1100 },
      ],
      remainingQty: 3,
      remainingAction: 'return_to_stock',
    });
    expect(r.avgUnitCost.toFixed(4)).toBe('206.6667');
    expect(r.netCost.toFixed(2)).toBe('2480.00');
    expect(r.returnToStock?.qty.toString()).toBe('3');
    expect(r.carryForward).toBeNull();
  });

  it('keeps discarded oil in the net cost', () => {
    const r = closeOilBatch({
      issues: [{ qty: 10, cost: 2000 }],
      remainingQty: 2,
      remainingAction: 'discard',
    });
    expect(r.netCost.toString()).toBe('2000');
    expect(r.discardedQty.toString()).toBe('2');
  });

  it('rejects remaining oil above what was issued', () => {
    expect(() =>
      closeOilBatch({
        issues: [{ qty: 10, cost: 2000 }],
        remainingQty: 11,
        remainingAction: 'discard',
      }),
    ).toThrow(DomainError);
  });
});

describe('allocateOilBatch (SRS 5.4)', () => {
  it('compares items by weight per unit', () => {
    const r = allocateOilBatch(
      900,
      [
        { productionId: 'samosa', actualOutput: 100, weightPerUnitKg: '0.05' },
        { productionId: 'chicken', actualOutput: 20, weightPerUnitKg: '0.5' },
      ],
      'output_weight',
    );
    expect(r.map((x) => x.allocatedCost.toString())).toEqual(['300', '600']);
  });

  it('requires staff shares to total 100%', () => {
    expect(() =>
      allocateOilBatch(
        1000,
        [
          { productionId: 'a', sharePct: 30 },
          { productionId: 'b', sharePct: 60 },
        ],
        'staff_estimate',
      ),
    ).toThrow(/90%/);
  });

  it('requires output and weight for the output method', () => {
    expect(() => allocateOilBatch(100, [{ productionId: 'a' }], 'output_weight')).toThrow(
      DomainError,
    );
  });
});
