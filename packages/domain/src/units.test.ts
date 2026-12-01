import { describe, expect, it } from 'vitest';
import { DomainError } from './errors';
import { convertQty, toBaseQty, type UnitDef } from './units';

const kg: UnitDef = { symbol: 'kg', dimension: 'weight', factor: 1 };
const g: UnitDef = { symbol: 'g', dimension: 'weight', factor: '0.001' };
const l: UnitDef = { symbol: 'L', dimension: 'volume', factor: 1 };
const pc: UnitDef = { symbol: 'pc', dimension: 'count', factor: 1 };
const dozen: UnitDef = { symbol: 'dozen', dimension: 'count', factor: 12 };

describe('units (BR-01, BR-02)', () => {
  it('converts within a dimension', () => {
    expect(convertQty(1, kg, g).toString()).toBe('1000');
    expect(convertQty(2, dozen, pc).toString()).toBe('24');
    expect(toBaseQty(250, g).toString()).toBe('0.25');
  });

  it('blocks conversion across dimensions', () => {
    expect(() => convertQty(1, kg, l)).toThrow(DomainError);
  });

  it('converts count to weight with the material factor (eggs at 0.05 kg each)', () => {
    expect(convertQty(2, dozen, kg, { countToWeightFactor: '0.05' }).toString()).toBe('1.2');
    expect(convertQty(600, g, pc, { countToWeightFactor: '0.05' }).toString()).toBe('12');
  });

  it('needs the factor for count/weight conversion', () => {
    expect(() => convertQty(1, pc, kg)).toThrow(/count-to-weight/);
  });
});
