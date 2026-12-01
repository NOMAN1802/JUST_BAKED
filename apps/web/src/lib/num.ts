import Decimal from 'decimal.js';

/** Exact decimal maths for on-screen previews (the API does the real calculations). */
export const D = (v: string | number | null | undefined) => {
  try {
    return new Decimal(v === null || v === undefined || v === '' ? 0 : v);
  } catch {
    return new Decimal(0);
  }
};

/** "12.500" → "12.5 kg". */
export const fmtQty = (v: string | number, unit?: string) => {
  const n = D(v);
  const text = n.toDecimalPlaces(3).toFixed().replace(/^-0$/, '0');
  return unit ? `${text} ${unit}` : text;
};

/** Signed quantity for movements: "+10 kg" / "−5 kg". */
export const fmtSignedQty = (v: string, unit?: string) => {
  const n = D(v);
  return `${n.gt(0) ? '+' : n.lt(0) ? '−' : ''}${fmtQty(n.abs().toFixed(), unit)}`;
};

/** Price per unit with up to 4 decimals: "৳66.25/kg". */
export const fmtRate = (v: string, unit: string) => `৳${D(v).toDecimalPlaces(4).toFixed()}/${unit}`;
