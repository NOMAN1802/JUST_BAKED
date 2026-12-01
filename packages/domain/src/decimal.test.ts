import { describe, expect, it } from 'vitest';
import { dec, roundMoney, roundQty } from './decimal';

describe('BR-14 rounding', () => {
  it('rounds money to 2 decimals, half up', () => {
    expect(roundMoney('121.055')).toBe('121.06');
    expect(roundMoney(2300 / 19)).toBe('121.05');
    expect(roundMoney('0')).toBe('0.00');
  });

  it('rounds quantities to 3 decimals', () => {
    expect(roundQty('2.4005')).toBe('2.401');
    expect(roundQty(1.5)).toBe('1.500');
  });

  it('does not suffer from float drift', () => {
    expect(dec('0.1').plus('0.2').toString()).toBe('0.3');
  });
});
