import { z } from 'zod';
import { isoDateSchema, paginationQuerySchema } from './common';
import { decimalString } from './master';
import { positiveDecimal, type PersonRef } from './purchases';
import type { RecordStatus } from './status';

const text = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max).nullable().optional(),
  );

export const ADJUSTMENT_TYPES = ['damage', 'count'] as const;
export type AdjustmentType = (typeof ADJUSTMENT_TYPES)[number];

/** FR-STK-04 (damage) and FR-STK-05 (stock count). Quantities in the material's base unit. */
export const adjustmentInputSchema = z
  .object({
    type: z.enum(ADJUSTMENT_TYPES),
    date: isoDateSchema,
    reasonId: z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional()),
    note: text(500),
    lines: z
      .array(
        z.object({
          materialId: z.uuid('Pick a material'),
          qty: decimalString(3, 'Quantity'),
          note: text(200),
        }),
      )
      .min(1, 'Add at least one material')
      .max(500),
  })
  .superRefine((v, ctx) => {
    if (v.type === 'damage' && !v.reasonId)
      ctx.addIssue({ code: 'custom', path: ['reasonId'], message: 'Pick a reason' });
    if (v.type === 'damage') {
      v.lines.forEach((l, i) => {
        if (Number(l.qty) <= 0)
          ctx.addIssue({
            code: 'custom',
            path: ['lines', i, 'qty'],
            message: 'Quantity must be greater than zero',
          });
      });
    }
    const ids = v.lines.map((l) => l.materialId);
    ids.forEach((id, i) => {
      if (ids.indexOf(id) !== i)
        ctx.addIssue({
          code: 'custom',
          path: ['lines', i, 'materialId'],
          message: 'This material is already listed',
        });
    });
  });
export type AdjustmentInput = z.input<typeof adjustmentInputSchema>;

export const adjustmentListQuerySchema = paginationQuerySchema.extend({
  type: z.enum(ADJUSTMENT_TYPES).optional(),
  status: z.enum(['draft', 'submitted', 'approved', 'rejected']).optional(),
});
export type AdjustmentListQuery = z.input<typeof adjustmentListQuerySchema>;

export interface AdjustmentDto {
  id: string;
  number: string;
  type: AdjustmentType;
  date: string;
  status: RecordStatus;
  reason: { id: string; name: string } | null;
  note: string | null;
  lines: {
    id: string;
    lineNo: number;
    material: { id: string; code: string; name: string; baseUnit: string };
    qty: string;
    systemQty: string | null;
    postedQty: string | null;
    postedValue: string | null;
    note: string | null;
  }[];
  createdBy: PersonRef;
  createdAt: string;
  submittedAt: string | null;
  approvedBy: PersonRef | null;
  approvedAt: string | null;
  rejectedBy: PersonRef | null;
  rejectionReason: string | null;
  updatedAt: string;
}

/** FR-STK-01. `reason` is required when the Admin changes locked opening stock. */
export const openingStockInputSchema = z.object({
  qty: positiveDecimal(3, 'Quantity'),
  unitCost: decimalString(6, 'Unit cost'),
  reason: text(300),
});
export type OpeningStockInput = z.input<typeof openingStockInputSchema>;

export interface OpeningStockRow {
  material: { id: string; code: string; name: string; baseUnit: string; standardPrice: string };
  entry: {
    qty: string;
    unitCost: string;
    date: string;
    enteredBy: PersonRef;
    lotTouched: boolean;
  } | null;
}
export interface OpeningStockDto {
  locked: boolean;
  lockedAt: string | null;
  lockedBy: PersonRef | null;
  rows: OpeningStockRow[];
}

export const liveStockQuerySchema = paginationQuerySchema.extend({
  categoryId: z.uuid().optional(),
  alert: z.enum(['low', 'out', 'any']).optional(),
});
export type LiveStockQuery = z.input<typeof liveStockQuerySchema>;

/** FR-STK-02 */
export interface LiveStockRow {
  material: {
    id: string;
    code: string;
    name: string;
    category: string;
    baseUnit: string;
    lowStockLimit: string;
    isReusable: boolean;
  };
  qty: string;
  value: string;
  avgCost: string | null;
  openLots: number;
  alert: 'low' | 'out' | null;
}

export interface LotDto {
  id: string;
  lotNo: string;
  source: string;
  sourceId: string | null;
  supplier: string | null;
  receivedDate: string;
  qtyIn: string;
  qtyRemaining: string;
  unitCost: string;
  value: string;
}

export interface LedgerRowDto {
  id: string;
  txnDate: string;
  txnType: string;
  txnId: string;
  txnRef: string;
  lotNo: string | null;
  qtyChange: string;
  unitCost: string;
  valueChange: string;
  balanceQty: string;
  balanceValue: string;
  createdAt: string;
}

/** FR-STK-06: one material on one day (quantity and value). */
export interface DailySheetRow {
  material: { id: string; code: string; name: string; baseUnit: string };
  opening: { qty: string; value: string };
  purchased: { qty: string; value: string };
  usedInProduction: { qty: string; value: string };
  issuedToOil: { qty: string; value: string };
  returned: { qty: string; value: string };
  damaged: { qty: string; value: string };
  adjusted: { qty: string; value: string };
  closing: { qty: string; value: string };
}

export interface StockAlertDto {
  id: string;
  objectType: 'material' | 'food_item';
  object: { id: string; code: string; name: string; unit: string };
  type: 'low' | 'out';
  qty: string;
  limit: string;
  raisedAt: string;
}

/** FR-DSH-04: an item waiting for the current user's approval. */
export interface ApprovalItem {
  kind:
    | 'purchase'
    | 'damage'
    | 'count'
    | 'production'
    | 'oil_batch'
    | 'oil_top_up'
    | 'oil_close'
    | 'leftover';
  id: string;
  number: string;
  date: string;
  submittedAt: string;
  createdBy: PersonRef;
  summary: string;
  amount: string | null;
  flags: number;
  link: string;
}
