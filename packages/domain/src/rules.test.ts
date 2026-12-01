import { describe, expect, it } from 'vitest';
import { alertLevel, alertTransition } from './alerts';
import { findRecipeCycle, wouldCreateRecipeCycle } from './recipes';
import { saleDedupKey } from './sales';

describe('recipe cycles (FR-RCP-06)', () => {
  it('finds direct and indirect cycles', () => {
    expect(findRecipeCycle({ dough: ['dough'] })).toEqual(['dough', 'dough']);
    expect(findRecipeCycle({ burger: ['bun'], bun: ['dough'], dough: ['burger'] })).toEqual([
      'burger',
      'bun',
      'dough',
      'burger',
    ]);
  });

  it('accepts a valid tree, including shared prepared items', () => {
    expect(
      findRecipeCycle({ burger: ['bun', 'sauce'], sandwich: ['bun', 'sauce'], bun: ['dough'] }),
    ).toBeNull();
  });

  it('checks a recipe edit before saving', () => {
    const graph = { burger: ['bun'], bun: ['dough'] };
    expect(wouldCreateRecipeCycle(graph, 'dough', ['burger'])).not.toBeNull();
    expect(wouldCreateRecipeCycle(graph, 'dough', [])).toBeNull();
  });
});

describe('stock alerts (FR-STK-08)', () => {
  it('levels: out at zero, low at or below limit', () => {
    expect(alertLevel(0, 25)).toBe('out');
    expect(alertLevel(25, 25)).toBe('low');
    expect(alertLevel('25.001', 25)).toBeNull();
    expect(alertLevel(3, null)).toBeNull();
  });

  it('escalates to out of stock and downgrades back to low', () => {
    expect(alertTransition('low', 0, 25)).toEqual({ next: 'out', action: 'escalate' });
    expect(alertTransition('out', 10, 25)).toEqual({ next: 'low', action: 'downgrade' });
    expect(alertTransition('out', 0, 25)).toEqual({ next: 'out', action: 'none' });
  });
});

describe('saleDedupKey (FR-SAL-05)', () => {
  it('uses source + sale id + line number when the sale has an id', () => {
    expect(
      saleDedupKey({
        source: 'api',
        externalSaleId: 's-9',
        lineNo: 2,
        saleDate: '2026-12-01',
        qty: 1,
        netAmount: 5,
      }),
    ).toBe('api|S-9|2');
  });

  it('normalises numbers and text so the same CSV row always gives the same key', () => {
    const a = saleDedupKey({
      source: 'csv',
      saleDate: '2026-12-01',
      itemCode: ' cb-01 ',
      qty: '2.000',
      netAmount: '360.00',
      receiptNo: 'r-1',
    });
    const b = saleDedupKey({
      source: 'csv',
      saleDate: '2026-12-01',
      itemCode: 'CB-01',
      qty: 2,
      netAmount: 360,
      receiptNo: 'R-1',
    });
    expect(a).toBe(b);
  });

  it('keeps different sources apart', () => {
    const line = {
      saleDate: '2026-12-01',
      itemCode: 'CB-01',
      qty: 2,
      netAmount: 360,
      receiptNo: 'R-1',
    };
    expect(saleDedupKey({ ...line, source: 'csv' })).not.toBe(
      saleDedupKey({ ...line, source: 'manual' }),
    );
  });
});
