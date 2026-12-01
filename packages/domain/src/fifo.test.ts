import { describe, expect, it } from 'vitest';
import { DomainError } from './errors';
import { consumeFifo, sortLotsFifo, type Lot } from './fifo';

const lots: Lot[] = [
  { id: 'c', lotNo: 'P-000010', receivedDate: '2026-12-01', qtyRemaining: 5, unitCost: 65 },
  { id: 'b', lotNo: 'P-000009', receivedDate: '2026-12-01', qtyRemaining: 5, unitCost: 62 },
  { id: 'a', lotNo: 'P-000001', receivedDate: '2026-11-28', qtyRemaining: 0, unitCost: 50 },
];

describe('consumeFifo (BR-03, FR-STK-07)', () => {
  it('orders by date then by lot number numerically', () => {
    expect(sortLotsFifo(lots).map((l) => l.id)).toEqual(['a', 'b', 'c']);
  });

  it('skips empty lots and spans several lots', () => {
    const r = consumeFifo(lots, 7);
    expect(r.allocations.map((a) => [a.lotId, a.qty.toString()])).toEqual([
      ['b', '5'],
      ['c', '2'],
    ]);
    expect(r.totalCost.toString()).toBe('440');
  });

  it('blocks consumption beyond stock and reports what is available', () => {
    try {
      consumeFifo(lots, 11);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(DomainError);
      expect((e as DomainError).code).toBe('INSUFFICIENT_STOCK');
      expect((e as DomainError).details).toEqual({ requested: '11', available: '10' });
    }
  });

  it('with allowShortage (sales import, FR-SAL-07) takes everything and returns the shortage', () => {
    const r = consumeFifo(lots, 12, { allowShortage: true });
    expect(r.consumedQty.toString()).toBe('10');
    expect(r.shortageQty.toString()).toBe('2');
  });

  it('works with decimal quantities without float drift', () => {
    const r = consumeFifo(
      [{ id: 'x', lotNo: '1', receivedDate: '2026-12-01', qtyRemaining: '0.3', unitCost: '0.1' }],
      '0.1',
    );
    expect(r.lotsAfter[0]?.qtyRemaining.toString()).toBe('0.2');
  });

  it('rejects zero or negative quantities', () => {
    expect(() => consumeFifo(lots, 0)).toThrow(DomainError);
  });
});
