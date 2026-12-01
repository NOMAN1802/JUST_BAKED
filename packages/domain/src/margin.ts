import { dec, type Dec, type DecimalInput } from './decimal';

export interface MarginResult {
  grossMargin: Dec;
  /** Gross margin ÷ net sales × 100; null when there are no sales. */
  marginPct: Dec | null;
}

/** BR-10: gross margin = net sales − COGS (COGS comes from finished lots consumed FIFO, BR-09). */
export const margin = (netSales: DecimalInput, cogs: DecimalInput): MarginResult => {
  const sales = dec(netSales);
  const grossMargin = sales.minus(cogs);
  return {
    grossMargin,
    marginPct: sales.isZero() ? null : grossMargin.dividedBy(sales).times(100),
  };
};
