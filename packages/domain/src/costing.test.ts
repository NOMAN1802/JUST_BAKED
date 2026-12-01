import { describe, expect, it } from 'vitest';
import { DomainError } from './errors';
import { extraCost, spreadMonthly } from './extraCost';
import { landedCosts } from './landedCost';
import { margin } from './margin';
import { needsVarianceReason, plannedIngredients, productionCost } from './production';

describe('landedCosts (SRS 5.2)', () => {
  it('leaves prices unchanged without charges', () => {
    expect(landedCosts([{ qty: 20, unitPrice: 185 }])[0]?.landedUnitCost.toString()).toBe('185');
  });

  it('spreads charges by quantity when every line is free', () => {
    const r = landedCosts(
      [
        { qty: 1, unitPrice: 0 },
        { qty: 3, unitPrice: 0 },
      ],
      40,
    );
    expect(r.map((l) => l.chargeShare.toString())).toEqual(['10', '30']);
  });

  it('rejects bad input', () => {
    expect(() => landedCosts([{ qty: 0, unitPrice: 1 }])).toThrow(DomainError);
    expect(() => landedCosts([{ qty: 1, unitPrice: 1 }], -5)).toThrow(DomainError);
  });
});

describe('production (FR-PRD-02/03/04, BR-04)', () => {
  it('plans ingredients = recipe qty × batches in base units', () => {
    const r = plannedIngredients(
      [
        { ingredientId: 'dough', qty: 2, unit: { dimension: 'weight', factor: 1 } },
        { ingredientId: 'sauce', qty: 500, unit: { dimension: 'weight', factor: '0.001' } },
      ],
      '1.5',
    );
    expect(r.map((l) => l.plannedQty.toString())).toEqual(['3', '0.75']);
  });

  it('asks for a reason only above the variance threshold', () => {
    expect(needsVarianceReason(10, '10.5')).toBe(false);
    expect(needsVarianceReason(10, '10.6')).toBe(true);
    expect(needsVarianceReason(10, 9, 15)).toBe(false);
  });

  it('refuses to cost zero output', () => {
    expect(() => productionCost({ materialCost: 100, actualOutput: 0 })).toThrow(DomainError);
  });
});

describe('extra costs (BR-07, BR-08)', () => {
  it('fixed per batch and percent of material cost', () => {
    expect(
      extraCost({
        method: 'fixed_per_batch',
        value: 50,
        batches: '1.5',
        materialCost: 999,
      }).toString(),
    ).toBe('75');
    expect(
      extraCost({
        method: 'percent_of_material',
        value: 5,
        batches: 3,
        materialCost: 1800,
      }).toString(),
    ).toBe('90');
  });

  it('spreads a monthly amount by material cost, totalling exactly', () => {
    const r = spreadMonthly(1000, [
      { productionId: 'a', materialCost: 1 },
      { productionId: 'b', materialCost: 1 },
      { productionId: 'c', materialCost: 1 },
    ]);
    expect(r.map((x) => x.amount.toFixed(2))).toEqual(['333.33', '333.33', '333.34']);
    expect(spreadMonthly(1000, [])).toEqual([]);
  });
});

describe('margin (BR-10)', () => {
  it('handles no sales', () => {
    expect(margin(0, 50).marginPct).toBeNull();
    expect(margin(0, 50).grossMargin.toString()).toBe('-50');
  });
});
