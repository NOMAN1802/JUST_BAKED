import { describe, expect, it } from 'vitest';
import { monthHasEnded, monthOf, monthRange, nextMonthStartRun, previousMonth } from './months';

describe('months (Asia/Dhaka)', () => {
  it('uses the Dhaka calendar day', () => {
    expect(monthOf(new Date('2026-11-30T18:30:00Z'))).toBe('2026-12'); // 00:30 on 1 Dec in Dhaka
    expect(monthOf(new Date('2026-11-30T17:59:00Z'))).toBe('2026-11');
  });
  it('steps back across a year and knows month lengths', () => {
    expect(previousMonth('2027-01')).toBe('2026-12');
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthHasEnded('2026-11', new Date('2026-12-02T00:00:00Z'))).toBe(true);
    expect(monthHasEnded('2026-12', new Date('2026-12-02T00:00:00Z'))).toBe(false);
  });
  it('schedules the next run for 00:30 on the 1st, Dhaka time', () => {
    expect(nextMonthStartRun(new Date('2026-12-02T05:00:00Z')).toISOString()).toBe(
      '2026-12-31T18:30:00.000Z',
    );
    expect(nextMonthStartRun(new Date('2026-11-30T18:00:00Z')).toISOString()).toBe(
      '2026-11-30T18:30:00.000Z',
    );
  });
});
