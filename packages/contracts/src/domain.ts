import { z } from 'zod';

/** BR-02: units convert only within one dimension. */
export const UNIT_DIMENSIONS = ['weight', 'volume', 'count'] as const;
export const unitDimensionSchema = z.enum(UNIT_DIMENSIONS);
export type UnitDimension = z.infer<typeof unitDimensionSchema>;

/** FR-SET-08 / BR-07 / BR-08: how an extra cost type is charged. */
export const CHARGE_METHODS = ['fixed_per_batch', 'percent_of_material', 'monthly_spread'] as const;
export const chargeMethodSchema = z.enum(CHARGE_METHODS);
export type ChargeMethod = z.infer<typeof chargeMethodSchema>;

/** FR-OIL-06 / SRS 5.4: how an oil batch's net cost is split across productions. */
export const OIL_SPLIT_METHODS = ['output_weight', 'staff_estimate'] as const;
export const oilSplitMethodSchema = z.enum(OIL_SPLIT_METHODS);
export type OilSplitMethod = z.infer<typeof oilSplitMethodSchema>;

/** FR-OIL-04: what happens to oil left when a batch closes. */
export const OIL_REMAINING_ACTIONS = ['carry_forward', 'return_to_stock', 'discard'] as const;
export const oilRemainingActionSchema = z.enum(OIL_REMAINING_ACTIONS);
export type OilRemainingAction = z.infer<typeof oilRemainingActionSchema>;

/** FR-SET-09: the effect of a leftover action. */
export const LEFTOVER_EFFECTS = [
  'keep_in_stock',
  'convert_to_item',
  'staff_meal',
  'waste',
] as const;
export const leftoverEffectSchema = z.enum(LEFTOVER_EFFECTS);
export type LeftoverEffect = z.infer<typeof leftoverEffectSchema>;

/** FR-STK-03: every kind of movement written to the stock ledger. */
export const STOCK_TXN_TYPES = [
  'opening',
  'purchase',
  'production_use',
  'oil_batch_issue',
  'return',
  'damage',
  'adjustment',
  'reversal',
] as const;
export const stockTxnTypeSchema = z.enum(STOCK_TXN_TYPES);
export type StockTxnType = z.infer<typeof stockTxnTypeSchema>;

/** FR-STK-08: stock alert levels. */
export const ALERT_TYPES = ['low', 'out'] as const;
export const alertTypeSchema = z.enum(ALERT_TYPES);
export type AlertType = z.infer<typeof alertTypeSchema>;

/** FR-SAL-01..03: where a sale line came from. */
export const SALE_SOURCES = ['api', 'csv', 'manual'] as const;
export const saleSourceSchema = z.enum(SALE_SOURCES);
export type SaleSource = z.infer<typeof saleSourceSchema>;

/**
 * FR-FGS-02: every kind of movement written to the finished-food ledger. A reversal is written
 * under the type it undoes, with the opposite sign, so daily sheets net out.
 */
export const FINISHED_TXN_TYPES = [
  'production',
  'production_use',
  'sale',
  'conversion',
  'staff_meal',
  'waste',
  /** Restated cost of stock still in a lot (an oil share added when the batch closes). */
  'cost_adjustment',
] as const;
export const finishedTxnTypeSchema = z.enum(FINISHED_TXN_TYPES);
export type FinishedTxnType = z.infer<typeof finishedTxnTypeSchema>;
