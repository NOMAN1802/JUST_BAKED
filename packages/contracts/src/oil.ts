import { z } from 'zod';
import { isoDateSchema, paginationQuerySchema } from './common';
import { LEFTOVER_EFFECTS, OIL_REMAINING_ACTIONS, OIL_SPLIT_METHODS } from './domain';
import { decimalString } from './master';
import type { FoodItemRef } from './production';
import { positiveDecimal, type PersonRef } from './purchases';

const text = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max).nullable().optional(),
  );

// ───────────────────────── Oil batches (FR-OIL) ─────────────────────────

/** SRS 6: draft → submitted → open (on approval) → closing (discard waiting for approval) → closed. */
export const OIL_BATCH_STATUSES = [
  'draft',
  'submitted',
  'rejected',
  'open',
  'closing',
  'closed',
] as const;
export type OilBatchStatus = (typeof OIL_BATCH_STATUSES)[number];

/** FR-OIL-01: open a batch of a reusable material. Stock leaves the store on approval. */
export const oilBatchInputSchema = z.object({
  date: isoDateSchema,
  materialId: z.uuid('Pick the oil'),
  qty: positiveDecimal(3, 'Quantity'),
  note: text(500),
});
export type OilBatchInput = z.input<typeof oilBatchInputSchema>;

/** FR-OIL-03: more oil added to an open batch (another stock issue, approved by the Manager). */
export const oilTopUpSchema = z.object({
  qty: positiveDecimal(3, 'Quantity'),
  note: text(300),
});
export type OilTopUpInput = z.input<typeof oilTopUpSchema>;

/** FR-OIL-04..06: close a batch. Discarding leftover oil needs the Manager's approval. */
export const oilCloseSchema = z
  .object({
    remainingQty: decimalString(3, 'Remaining oil'),
    remainingAction: z.enum(OIL_REMAINING_ACTIONS),
    discardReason: text(300),
    splitMethod: z.enum(OIL_SPLIT_METHODS),
    shares: z
      .array(z.object({ productionId: z.uuid(), sharePct: decimalString(4, 'Share') }))
      .default([]),
  })
  .superRefine((v, ctx) => {
    if (v.remainingAction === 'discard' && Number(v.remainingQty) > 0 && !v.discardReason)
      ctx.addIssue({
        code: 'custom',
        path: ['discardReason'],
        message: 'Say why the oil is thrown away',
      });
  });
export type OilCloseInput = z.input<typeof oilCloseSchema>;

export const oilBatchListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(OIL_BATCH_STATUSES).optional(),
  materialId: z.uuid().optional(),
});
export type OilBatchListQuery = z.input<typeof oilBatchListQuerySchema>;

export interface OilBatchSummaryDto {
  id: string;
  number: string;
  date: string;
  kitchen: { id: string; name: string };
  material: { id: string; code: string; name: string; unit: string };
  status: OilBatchStatus;
  issuedQty: string;
  issuedCost: string;
  linkCount: number;
  netCost: string | null;
  /** FR-OIL-07: open longer than the reminder setting. */
  stale: boolean;
  createdBy: PersonRef;
}

export interface OilBatchDto extends OilBatchSummaryDto {
  note: string | null;
  splitMethod: (typeof OIL_SPLIT_METHODS)[number];
  carriedFrom: { id: string; number: string } | null;
  carriedTo: { id: string; number: string } | null;
  issues: {
    id: string;
    kind: 'open' | 'top_up' | 'carry_in';
    status: 'pending' | 'posted' | 'rejected';
    date: string;
    qty: string;
    cost: string | null;
    note: string | null;
    createdBy: PersonRef;
  }[];
  links: {
    production: {
      id: string;
      number: string;
      date: string;
      foodItem: FoodItemRef;
      actualOutput: string;
      /** kg of output used for the output-weight split, or null when the item has no weight. */
      outputKg: string | null;
    };
    sharePct: string | null;
    allocatedCost: string | null;
  }[];
  /** Productions that name this batch but are not approved yet (they block closing). */
  pendingProductions: { id: string; number: string; status: string }[];
  close: {
    remainingQty: string;
    remainingAction: (typeof OIL_REMAINING_ACTIONS)[number];
    discardReason: string | null;
    remainingValue: string | null;
    requestedBy: PersonRef | null;
    closedBy: PersonRef | null;
    closedAt: string | null;
  } | null;
  avgUnitCost: string | null;
  submittedAt: string | null;
  approvedBy: PersonRef | null;
  approvedAt: string | null;
  rejectedBy: PersonRef | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

// ───────────────────────── Leftovers (FR-LFT) ─────────────────────────

/** FR-LFT-01..04 */
export const leftoverInputSchema = z.object({
  date: isoDateSchema,
  foodItemId: z.uuid('Pick a food item'),
  qty: positiveDecimal(3, 'Quantity'),
  actionId: z.uuid('Pick what happens to it'),
  convertToItemId: z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional()),
  convertQty: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    decimalString(3, 'Quantity made').nullable(),
  ),
  note: text(300),
});
export type LeftoverInput = z.input<typeof leftoverInputSchema>;

export const leftoverListQuerySchema = paginationQuerySchema.extend({
  effect: z.enum(LEFTOVER_EFFECTS).optional(),
  status: z.enum(['saved', 'submitted', 'approved', 'rejected']).optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});
export type LeftoverListQuery = z.input<typeof leftoverListQuerySchema>;

export interface LeftoverDto {
  id: string;
  number: string;
  date: string;
  kitchen: { id: string; name: string };
  foodItem: FoodItemRef;
  qty: string;
  action: { id: string; name: string; effect: (typeof LEFTOVER_EFFECTS)[number] };
  convertTo: { item: FoodItemRef; qty: string } | null;
  note: string | null;
  status: 'saved' | 'submitted' | 'approved' | 'rejected';
  /** Value at cost: posted value once stock moved, else the FIFO estimate. */
  cost: string;
  posted: boolean;
  createdBy: PersonRef;
  createdAt: string;
  approvedBy: PersonRef | null;
  approvedAt: string | null;
  rejectedBy: PersonRef | null;
  rejectionReason: string | null;
}

/** FR-LFT-04 / BR-11: cost by leftover effect for a period (waste and staff meal are not COGS). */
export interface LeftoverSummaryDto {
  from: string | null;
  to: string | null;
  rows: { effect: (typeof LEFTOVER_EFFECTS)[number]; count: number; cost: string }[];
}

// ───────────────────────── Material returns (FR-LFT-05) ─────────────────────────

export const materialReturnSchema = z.object({
  productionLineId: z.uuid(),
  qty: positiveDecimal(3, 'Quantity'),
  note: text(300),
});
export type MaterialReturnInput = z.input<typeof materialReturnSchema>;

/** Read-only lookups for the kitchen screens (kitchen staff have no master-data access). */
export interface OilOptionsDto {
  materials: { id: string; code: string; name: string; unit: string; inStock: string }[];
  splitMethod: (typeof OIL_SPLIT_METHODS)[number];
}
export interface LeftoverOptionsDto {
  actions: { id: string; name: string; effect: (typeof LEFTOVER_EFFECTS)[number] }[];
  /** Items with finished stock, oldest-cost first value per unit. */
  items: (FoodItemRef & { inStock: string })[];
  preparedItems: FoodItemRef[];
  approvalValue: number;
}
