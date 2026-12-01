import { describe, expect, it } from 'vitest';
import { allocateByWeights } from './allocation';
import { DomainError } from './errors';

describe('allocateByWeights (BR-06)', () => {
  it('splits proportionally', () => {
    expect(allocateByWeights(100, [600, 400]).map(String)).toEqual(['60', '40']);
  });

  it('puts the rounding difference on the last share so shares total exactly', () => {
    const shares = allocateByWeights(100, [1, 1, 1]);
    expect(shares.map((x) => x.toFixed(2))).toEqual(['33.33', '33.33', '33.34']);
    expect(shares.reduce((a, b) => a.plus(b)).toFixed(2)).toBe('100.00');
  });

  it('returns [] for no weights and rejects zero or negative weights', () => {
    expect(allocateByWeights(10, [])).toEqual([]);
    expect(() => allocateByWeights(10, [0, 0])).toThrow(DomainError);
    expect(() => allocateByWeights(10, [5, -1])).toThrow(DomainError);
  });
});
