import { z } from 'zod';
import { isoDateSchema, paginationQuerySchema } from './common';
import { decimalString } from './master';
import type { RecordStatus } from './status';

const text = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max).nullable().optional(),
  );

export const positiveDecimal = (dp: number, label: string) =>
  decimalString(dp, label).refine((v) => Number(v) > 0, `${label} must be greater than zero`);

export const CHARGE_KINDS = ['transport', 'labour', 'other'] as const;
export type ChargeKind = (typeof CHARGE_KINDS)[number];

export const purchaseLineInputSchema = z.object({
  materialId: z.uuid('Pick a material'),
  unitId: z.uuid('Pick a unit'),
  qty: positiveDecimal(3, 'Quantity'),
  unitPrice: decimalString(4, 'Price'),
});

/** FR-PUR-01: one optional attachment per purchase (supplier invoice or receipt). */
export const PURCHASE_ATTACHMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export type PurchaseAttachmentType = (typeof PURCHASE_ATTACHMENT_TYPES)[number];
/** 3 MB: as base64 inside JSON it stays under the 4.5 MB request cap of the Vercel deployment. */
export const PURCHASE_ATTACHMENT_MAX_BYTES = 3 * 1024 * 1024;

export const purchaseAttachmentInputSchema = z.object({
  fileName: z.string().trim().min(1, 'The file needs a name').max(200),
  /** File content, base64 (at most PURCHASE_ATTACHMENT_MAX_BYTES once decoded). */
  content: z
    .string()
    .min(1, 'The file is empty')
    .max(Math.ceil(PURCHASE_ATTACHMENT_MAX_BYTES / 3) * 4 + 4, 'The file is larger than 3 MB'),
});
export type PurchaseAttachmentInput = z.input<typeof purchaseAttachmentInputSchema>;

export interface PurchaseAttachmentDto {
  fileName: string;
  mimeType: PurchaseAttachmentType;
  /** Bytes. */
  size: number;
  uploadedBy: PersonRef;
  uploadedAt: string;
}

export const purchaseChargeInputSchema = z.object({
  kind: z.enum(CHARGE_KINDS),
  label: text(80),
  amount: positiveDecimal(2, 'Amount'),
});

/** FR-PUR-01/02: a purchase with its lines and extra charges. Saved as a draft. */
export const purchaseInputSchema = z.object({
  date: isoDateSchema,
  supplierId: z.uuid('Pick a supplier'),
  invoiceNo: text(60),
  note: text(500),
  lines: z.array(purchaseLineInputSchema).min(1, 'Add at least one item').max(200),
  charges: z.array(purchaseChargeInputSchema).max(20).default([]),
});
export type PurchaseInput = z.input<typeof purchaseInputSchema>;

export const reasonSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(500),
});
export type ReasonInput = z.infer<typeof reasonSchema>;

export const purchaseListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['draft', 'submitted', 'approved', 'rejected', 'reversed']).optional(),
  supplierId: z.uuid().optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});
export type PurchaseListQuery = z.input<typeof purchaseListQuerySchema>;

export interface PersonRef {
  id: string;
  name: string;
}

export interface PurchaseSummaryDto {
  id: string;
  number: string;
  date: string;
  supplier: { id: string; name: string };
  invoiceNo: string | null;
  status: RecordStatus;
  lineCount: number;
  flaggedLines: number;
  total: string;
  createdBy: PersonRef;
  createdAt: string;
}

export interface PurchaseLineDto {
  id: string;
  lineNo: number;
  material: { id: string; code: string; name: string; baseUnit: string };
  unit: { id: string; symbol: string };
  qty: string;
  unitPrice: string;
  baseQty: string;
  basePrice: string;
  lineValue: string;
  chargeShare: string;
  landedUnitCost: string;
  priceFlag: boolean;
  lastBasePrice: string | null;
  lot: { id: string; lotNo: string; qtyRemaining: string } | null;
}

export interface PurchaseDto extends Omit<PurchaseSummaryDto, 'lineCount' | 'flaggedLines'> {
  note: string | null;
  storeId: string;
  subtotal: string;
  chargesTotal: string;
  lines: PurchaseLineDto[];
  charges: { id: string; kind: ChargeKind; label: string | null; amount: string }[];
  attachment: PurchaseAttachmentDto | null;
  submittedAt: string | null;
  approvedBy: PersonRef | null;
  approvedAt: string | null;
  rejectedBy: PersonRef | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  reversedBy: PersonRef | null;
  reversedAt: string | null;
  reversalReason: string | null;
  updatedAt: string;
}

/** FR-PUR-06: price history for a material, optionally one supplier. */
export const priceHistoryQuerySchema = z.object({
  materialId: z.uuid(),
  supplierId: z.uuid().optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});
export type PriceHistoryQuery = z.input<typeof priceHistoryQuerySchema>;

export interface PriceHistoryDto {
  material: { id: string; code: string; name: string; baseUnit: string };
  points: {
    date: string;
    purchaseId: string;
    purchaseNumber: string;
    supplier: string;
    basePrice: string;
    landedUnitCost: string;
    baseQty: string;
  }[];
  stats: {
    last: string | null;
    lowest: string | null;
    highest: string | null;
    average: string | null;
  };
}
