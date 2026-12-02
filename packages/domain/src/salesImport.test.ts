import { describe, expect, it } from 'vitest';
import { itemMappingKey, parseDmy, parseSaleRow } from './salesImport';

const row = {
  sale_date: '01/12/2026',
  sale_time: '13:45',
  receipt_no: 'R-10234',
  line_no: '1',
  item_code: 'CB-01',
  item_name: 'Chicken Burger',
  quantity: '2',
  unit_price: '180',
  discount: '0',
  net_amount: '360',
  outlet: 'Main',
};

describe('sales rows (SRS 8.2, FR-SAL-02)', () => {
  it('reads the SRS example row', () => {
    const r = parseSaleRow(row);
    expect(r).toEqual({
      ok: true,
      line: expect.objectContaining({
        saleDate: '2026-12-01',
        receiptNo: 'R-10234',
        lineNo: 1,
        qty: '2',
        netAmount: '360',
        discount: '0',
      }),
    });
  });
  it('lists every problem with the row', () => {
    const r = parseSaleRow({ sale_date: '31/02/2026', quantity: 'two', net_amount: '' });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.errors).toEqual([
        'sale_date "31/02/2026" is not a DD/MM/YYYY date',
        'receipt_no is missing',
        'item_code or item_name is needed',
        'quantity "two" is not a number',
        'net_amount is missing',
      ]);
  });
  it('accepts returns as negative lines and ৳ with thousands separators', () => {
    const r = parseSaleRow({ ...row, quantity: '-1', net_amount: '-৳1,180.50' });
    expect(r.ok && r.line.netAmount).toBe('-1180.5');
    expect(parseSaleRow({ ...row, quantity: '-1', net_amount: '180' }).ok).toBe(false);
  });
  it('parses day-first dates only when they exist', () => {
    expect(parseDmy('1/2/2026')).toBe('2026-02-01');
    expect(parseDmy('2026-02-01')).toBeNull();
  });
  it('keys mappings by code, else by tidy name (FR-SAL-04)', () => {
    expect(itemMappingKey(' cb-01 ', 'x')).toBe('CODE:CB-01');
    expect(itemMappingKey(null, ' Chicken   burger ')).toBe('NAME:CHICKEN BURGER');
  });
});
