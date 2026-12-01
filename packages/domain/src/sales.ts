import type { SaleSource } from '@jb/contracts';
import { dec, type DecimalInput } from './decimal';

export interface SaleKeyInput {
  source: SaleSource;
  externalSaleId?: string | null;
  lineNo?: number | string | null;
  /** ISO date `YYYY-MM-DD`. */
  saleDate: string;
  itemCode?: string | null;
  itemName?: string | null;
  qty: DecimalInput;
  netAmount: DecimalInput;
  receiptNo?: string | null;
}

const norm = (v: string | null | undefined): string => (v ?? '').trim().toUpperCase();

/**
 * FR-SAL-05: the identity of a sale line, used to skip duplicates on re-import.
 * With an external sale id: source + sale id + line number.
 * Without one (CSV): source + date + item + quantity + amount + receipt number.
 */
export const saleDedupKey = (line: SaleKeyInput): string => {
  if (line.externalSaleId) {
    return [line.source, norm(line.externalSaleId), String(line.lineNo ?? 1)].join('|');
  }
  return [
    line.source,
    line.saleDate,
    norm(line.itemCode) || norm(line.itemName),
    dec(line.qty).toString(),
    dec(line.netAmount).toString(),
    norm(line.receiptNo),
  ].join('|');
};

/**
 * Splits incoming lines into new ones and duplicates, against keys already stored and
 * against repeats inside the same file.
 */
export const partitionDuplicateSales = <T extends SaleKeyInput>(
  lines: readonly T[],
  existingKeys: ReadonlySet<string>,
): { fresh: Array<T & { key: string }>; duplicates: Array<T & { key: string }> } => {
  const seen = new Set(existingKeys);
  const fresh: Array<T & { key: string }> = [];
  const duplicates: Array<T & { key: string }> = [];
  for (const line of lines) {
    const key = saleDedupKey(line);
    (seen.has(key) ? duplicates : fresh).push({ ...line, key });
    seen.add(key);
  }
  return { fresh, duplicates };
};
