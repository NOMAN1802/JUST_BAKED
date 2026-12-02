/**
 * FR-SAL-01 / SRS 8.1: the connection to the client's sales application, kept behind an adapter so
 * nothing else depends on it. The real adapter is written when the client's API documentation
 * arrives (SRS 10.2); until then no adapter is set and "Sync now" says so.
 */
export interface ExternalSaleLine {
  saleId: string;
  lineNo: number;
  /** ISO date-time of the sale. */
  saleAt: string;
  itemCode: string | null;
  itemName: string | null;
  qty: string;
  unitPrice: string | null;
  discount: string | null;
  netAmount: string;
  outlet: string | null;
  /** Cancelled and returned lines come in as negative lines (FR-SAL-08). */
  status: 'completed' | 'cancelled' | 'returned';
}

export interface SalesAdapter {
  name: string;
  /** Sales changed at or after `since`, all pages. */
  fetchSince: (since: Date) => Promise<ExternalSaleLine[]>;
}

let current: SalesAdapter | null = null;

export const getSalesAdapter = (): SalesAdapter | null => current;

/** Sets the adapter (at start-up once it exists; tests use a fake). */
export const setSalesAdapter = (adapter: SalesAdapter | null) => {
  current = adapter;
};
