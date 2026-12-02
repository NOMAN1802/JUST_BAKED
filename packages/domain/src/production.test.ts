import { describe, expect, it } from 'vitest';
import { estimateFifoCost } from './fifo';
import { findShortages, variancePct } from './production';

describe('findShortages (FR-PRD-09)', () => {
  it('AT-04: lists an ingredient whose total need is more than its stock', () => {
    const s = findShortages(
      [
        { key: 'material:flour', qty: '12' },
        { key: 'material:sugar', qty: '1' },
      ],
      { 'material:flour': '10', 'material:sugar': '5' },
    );
    expect(s).toHaveLength(1);
    expect(s[0]!.key).toBe('material:flour');
    expect(s[0]!.needed.toString()).toBe('12');
    expect(s[0]!.available.toString()).toBe('10');
  });

  it('adds up two needs for the same stock before comparing', () => {
    const s = findShortages(
      [
        { key: 'item:dough', qty: '3' },
        { key: 'item:dough', qty: '3' },
      ],
      { 'item:dough': '5' },
    );
    expect(s.map((x) => x.needed.toString())).toEqual(['6']);
  });

  it('treats missing stock as zero and returns nothing when everything is covered', () => {
    expect(findShortages([{ key: 'material:egg', qty: '1' }], {})[0]!.available.toString()).toBe(
      '0',
    );
    expect(findShortages([{ key: 'material:egg', qty: '2' }], { 'material:egg': '2' })).toEqual([]);
  });
});

describe('variancePct (FR-PRD-03)', () => {
  it('is signed and relative to planned', () => {
    expect(variancePct('10', '10.6')!.toString()).toBe('6');
    expect(variancePct('10', '9')!.toString()).toBe('-10');
    expect(variancePct('0', '1')).toBeNull();
  });
});

describe('estimateFifoCost (FR-RCP-05)', () => {
  const lots = [
    { id: 'a', lotNo: 'P-1', receivedDate: '2026-11-01', qtyRemaining: '10', unitCost: '60' },
    { id: 'b', lotNo: 'P-2', receivedDate: '2026-11-05', qtyRemaining: '10', unitCost: '70' },
  ];

  it('prices from the oldest lots first, like a real production (AT-01 numbers)', () => {
    const e = estimateFifoCost(lots, '15', null);
    expect(e.cost.toString()).toBe('950');
    expect(e.basis).toBe('fifo');
  });

  it('prices what stock cannot cover at the fallback cost', () => {
    const e = estimateFifoCost(lots, '25', '80');
    expect(e.cost.toString()).toBe('1700'); // 600 + 700 + 5 × 80
    expect(e.basis).toBe('partial');
  });

  it('uses only the fallback when there are no lots, or reports no price', () => {
    expect(estimateFifoCost([], '2', '50').cost.toString()).toBe('100');
    expect(estimateFifoCost([], '2', '50').basis).toBe('standard');
    expect(estimateFifoCost([], '2', null).basis).toBe('none');
  });
});

describe('outputWeightKg (SRS 5.4)', () => {
  it('uses weight per unit, else the weight unit, else gives up', async () => {
    const { outputWeightKg } = await import('./oil');
    expect(outputWeightKg('20', { dimension: 'count', factor: '1' }, '0.25')!.toString()).toBe('5');
    expect(outputWeightKg('1500', { dimension: 'weight', factor: '0.001' }, null)!.toString()).toBe(
      '1.5',
    );
    expect(outputWeightKg('10', { dimension: 'count', factor: '1' }, null)).toBeNull();
  });
});

describe('leftoverNeedsApproval (FR-LFT-06)', () => {
  it('needs approval only above the limit', async () => {
    const { leftoverNeedsApproval } = await import('./production');
    expect(leftoverNeedsApproval('1000', '1000')).toBe(false);
    expect(leftoverNeedsApproval('1000.01', '1000')).toBe(true);
  });
});
