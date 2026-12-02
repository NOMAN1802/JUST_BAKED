import { dec } from './decimal';

/** One row of a sales file after the column map, as text (SRS 8.2). */
export interface RawSaleRow {
  sale_date?: string;
  sale_time?: string;
  receipt_no?: string;
  line_no?: string;
  item_code?: string;
  item_name?: string;
  quantity?: string;
  unit_price?: string;
  discount?: string;
  net_amount?: string;
  outlet?: string;
}

export interface ParsedSaleRow {
  /** ISO `YYYY-MM-DD`. */
  saleDate: string;
  saleTime: string | null;
  receiptNo: string;
  lineNo: number | null;
  itemCode: string | null;
  itemName: string | null;
  /** Negative for returns (FR-SAL-08). */
  qty: string;
  unitPrice: string | null;
  discount: string;
  netAmount: string;
  outlet: string | null;
}

const t = (v: string | undefined) => (v ?? '').trim();
const NUM = /^-?\d+(\.\d+)?$/;

/** `DD/MM/YYYY` (also `D/M/YYYY`) → ISO, or null if it is not a real date. */
export const parseDmy = (v: string): string | null => {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v.trim());
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d)
    return null;
  return date.toISOString().slice(0, 10);
};

/** Removes thousands separators and a leading ৳ so "৳1,250.50" reads as 1250.50. */
const cleanNumber = (v: string) => v.replace(/[৳,\s]/g, '');

/**
 * SRS 8.2 / FR-SAL-02: checks one row and converts it. Required: sale date (DD/MM/YYYY), receipt
 * number, item code or name, quantity and net amount. Money keeps 2 decimals, quantity 3 (BR-14).
 */
export const parseSaleRow = (
  row: RawSaleRow,
): { ok: true; line: ParsedSaleRow } | { ok: false; errors: string[] } => {
  const errors: string[] = [];
  const saleDate = parseDmy(t(row.sale_date));
  if (!t(row.sale_date)) errors.push('sale_date is missing');
  else if (!saleDate) errors.push(`sale_date "${t(row.sale_date)}" is not a DD/MM/YYYY date`);
  if (!t(row.receipt_no)) errors.push('receipt_no is missing');
  if (!t(row.item_code) && !t(row.item_name)) errors.push('item_code or item_name is needed');

  const number = (field: keyof RawSaleRow, required: boolean, dp: number) => {
    const raw = cleanNumber(t(row[field]));
    if (!raw) {
      if (required) errors.push(`${field} is missing`);
      return null;
    }
    if (!NUM.test(raw)) {
      errors.push(`${field} "${t(row[field])}" is not a number`);
      return null;
    }
    return dec(raw).toDecimalPlaces(dp).toFixed();
  };
  const qty = number('quantity', true, 3);
  const unitPrice = number('unit_price', false, 2);
  const discount = number('discount', false, 2) ?? '0';
  const netAmount = number('net_amount', true, 2);
  if (qty !== null && dec(qty).isZero()) errors.push('quantity cannot be zero');
  if (
    qty !== null &&
    netAmount !== null &&
    dec(qty).isNegative() !== dec(netAmount).isNegative() &&
    !dec(netAmount).isZero()
  )
    errors.push('quantity and net_amount must both be negative for a return');
  const lineNoRaw = t(row.line_no);
  if (lineNoRaw && !/^\d+$/.test(lineNoRaw))
    errors.push(`line_no "${lineNoRaw}" is not a whole number`);
  const time = t(row.sale_time);
  if (time && !/^\d{1,2}:\d{2}(:\d{2})?$/.test(time))
    errors.push(`sale_time "${time}" is not HH:MM`);

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    line: {
      saleDate: saleDate!,
      saleTime: time || null,
      receiptNo: t(row.receipt_no),
      lineNo: lineNoRaw ? Number(lineNoRaw) : null,
      itemCode: t(row.item_code) || null,
      itemName: t(row.item_name) || null,
      qty: qty!,
      unitPrice,
      discount,
      netAmount: netAmount!,
      outlet: t(row.outlet) || null,
    },
  };
};

/** FR-SAL-04: the key a mapping is stored under: the external code if there is one, else the name. */
export const itemMappingKey = (
  code: string | null | undefined,
  name: string | null | undefined,
): string => {
  const c = (code ?? '').trim().toUpperCase();
  return c ? `CODE:${c}` : `NAME:${(name ?? '').trim().toUpperCase().replace(/\s+/g, ' ')}`;
};
