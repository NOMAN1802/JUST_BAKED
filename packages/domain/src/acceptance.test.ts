/**
 * SRS 10.1 acceptance tests that are pure business rules (AT-01, 02, 05, 06, 07, 08, 09),
 * plus the worked example from PRD Part D. Each test quotes the SRS scenario and expected result.
 */
import { describe, expect, it } from 'vitest';
import {
  alertTransition,
  allocateOilBatch,
  closeOilBatch,
  consumeFifo,
  landedCosts,
  margin,
  partitionDuplicateSales,
  productionCost,
  roundMoney,
  type Lot,
} from './index';

const s = (d: { toFixed: (dp: number) => string }, dp = 2) => d.toFixed(dp);

describe('SRS acceptance tests', () => {
  it('AT-01: buy 10 kg flour at ৳60 then 10 kg at ৳70; produce using 15 kg → ৳950 used, 5 kg left at ৳70', () => {
    const lots: Lot[] = [
      { id: 'b', lotNo: 'P-000002', receivedDate: '2026-12-05', qtyRemaining: 10, unitCost: 70 },
      { id: 'a', lotNo: 'P-000001', receivedDate: '2026-12-01', qtyRemaining: 10, unitCost: 60 },
    ];
    const r = consumeFifo(lots, 15);
    expect(s(r.totalCost)).toBe('950.00');
    expect(r.allocations.map((a) => [a.lotId, a.qty.toString(), a.unitCost.toString()])).toEqual([
      ['a', '10', '60'],
      ['b', '5', '70'],
    ]);
    const left = r.lotsAfter.filter((l) => l.qtyRemaining.gt(0));
    expect(left).toHaveLength(1);
    expect(left[0]?.id).toBe('b');
    expect(left[0]?.qtyRemaining.toString()).toBe('5');
  });

  it('AT-02: ৳100 transport over two lines worth ৳600 and ৳400 → ৳60 and ৳40', () => {
    const [l1, l2] = landedCosts(
      [
        { qty: 10, unitPrice: 60 },
        { qty: 8, unitPrice: 50 },
      ],
      100,
    );
    expect(s(l1!.chargeShare)).toBe('60.00');
    expect(s(l2!.chargeShare)).toBe('40.00');
    expect(s(l1!.landedUnitCost)).toBe('66.00');
    expect(s(l2!.landedUnitCost)).toBe('55.00');
  });

  describe('oil batch: 10 kg at ৳200/kg; fast food 5 kg output, lunch 15 kg output; 2 kg carried forward', () => {
    const closed = closeOilBatch({
      issues: [{ qty: 10, cost: 2000 }],
      remainingQty: 2,
      remainingAction: 'carry_forward',
    });

    it('AT-05: net cost ৳1,600; fast food ৳400, lunch ৳1,200; new batch starts with 2 kg at ৳200/kg', () => {
      expect(s(closed.netCost)).toBe('1600.00');
      const [fast, lunch] = allocateOilBatch(
        closed.netCost,
        [
          { productionId: 'fast', actualOutput: 5, weightPerUnitKg: 1 },
          { productionId: 'lunch', actualOutput: 15, weightPerUnitKg: 1 },
        ],
        'output_weight',
      );
      expect(s(fast!.allocatedCost)).toBe('400.00');
      expect(s(lunch!.allocatedCost)).toBe('1200.00');
      expect(closed.carryForward?.qty.toString()).toBe('2');
      expect(s(closed.carryForward!.unitCost)).toBe('200.00');
    });

    it('AT-06: same batch closed with staff estimate 30% / 70% → fast food ৳480, lunch ৳1,120', () => {
      const [fast, lunch] = allocateOilBatch(
        closed.netCost,
        [
          { productionId: 'fast', sharePct: 30 },
          { productionId: 'lunch', sharePct: 70 },
        ],
        'staff_estimate',
      );
      expect(s(fast!.allocatedCost)).toBe('480.00');
      expect(s(lunch!.allocatedCost)).toBe('1120.00');
    });
  });

  it('AT-07: recipe expects 40 pieces, actual output 38 → unit cost = total ÷ 38; yield 95%', () => {
    const r = productionCost({ materialCost: 3800, actualOutput: 38, plannedOutput: 40 });
    expect(s(r.unitCost)).toBe('100.00');
    expect(s(r.yieldPct!, 1)).toBe('95.0');
  });

  it('AT-08: one alert at the limit, none repeated on further use, resolved when a purchase lifts stock above it', () => {
    const limit = 25;
    const steps: Array<[number, string]> = [];
    let active: 'low' | 'out' | null = null;
    for (const qty of [40, 25, 20, 12, 60]) {
      const t = alertTransition(active, qty, limit);
      steps.push([qty, t.action]);
      active = t.next;
    }
    expect(steps).toEqual([
      [40, 'none'],
      [25, 'raise'],
      [20, 'none'],
      [12, 'none'],
      [60, 'resolve'],
    ]);
    expect(active).toBeNull();
  });

  it('AT-09: same CSV file imported twice → second import skips all lines as duplicates', () => {
    const file = [
      {
        source: 'csv' as const,
        saleDate: '2026-12-01',
        receiptNo: 'R-10234',
        itemCode: 'CB-01',
        qty: '2',
        netAmount: '360',
      },
      {
        source: 'csv' as const,
        saleDate: '2026-12-01',
        receiptNo: 'R-10234',
        itemCode: 'CK-05',
        qty: '1',
        netAmount: '140',
      },
    ];
    const first = partitionDuplicateSales(file, new Set());
    expect(first.fresh).toHaveLength(2);
    const second = partitionDuplicateSales(file, new Set(first.fresh.map((l) => l.key)));
    expect(second.fresh).toHaveLength(0);
    expect(second.duplicates).toHaveLength(2);
  });

  it('PRD Part D example: 20 burgers, ৳2,300 total, 19 made → ৳121 each; 19 sold at ৳180 → ৳1,120 margin (~33%)', () => {
    const cost = productionCost({
      materialCost: 1800,
      oilCost: 150,
      extraCost: 250 + 100,
      actualOutput: 19,
      plannedOutput: 20,
    });
    expect(s(cost.totalCost)).toBe('2300.00');
    expect(roundMoney(cost.unitCost)).toBe('121.05');
    const m = margin(19 * 180, cost.totalCost);
    expect(s(m.grossMargin)).toBe('1120.00');
    expect(s(m.marginPct!, 0)).toBe('33');
  });
});
