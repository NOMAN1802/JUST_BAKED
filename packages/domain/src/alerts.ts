import type { AlertType } from '@jb/contracts';
import { dec, type DecimalInput } from './decimal';

export type AlertAction = 'none' | 'raise' | 'escalate' | 'downgrade' | 'resolve';

export interface AlertTransition {
  /** The alert that should be active after this stock change, or null. */
  next: AlertType | null;
  action: AlertAction;
}

/** The alert level that stock should have: out at zero, low at or below the limit (FR-STK-08). */
export const alertLevel = (
  qty: DecimalInput,
  lowStockLimit: DecimalInput | null | undefined,
): AlertType | null => {
  const q = dec(qty);
  if (q.lte(0)) return 'out';
  if (lowStockLimit !== null && lowStockLimit !== undefined && q.lte(lowStockLimit)) return 'low';
  return null;
};

/**
 * FR-STK-08 / AT-08: decides what happens to an object's single active alert after a stock change.
 * An alert is raised once, is not repeated while it stays active, escalates to out-of-stock at zero,
 * and resolves on its own when stock rises above the limit.
 */
export const alertTransition = (
  current: AlertType | null,
  qty: DecimalInput,
  lowStockLimit: DecimalInput | null | undefined,
): AlertTransition => {
  const next = alertLevel(qty, lowStockLimit);
  if (next === current) return { next, action: 'none' };
  if (current === null) return { next, action: 'raise' };
  if (next === null) return { next, action: 'resolve' };
  return { next, action: next === 'out' ? 'escalate' : 'downgrade' };
};
