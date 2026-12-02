import { z } from 'zod';
import { isoDateSchema, paginationQuerySchema } from './common';
import type { SaleSource } from './domain';
import { decimalString } from './master';
import type { FoodItemRef } from './production';
import type { PersonRef } from './purchases';
import type { ImportRunStatus } from './status';

const text = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max).nullable().optional(),
  );

/** SRS 8.2: the columns of a sales file. Required ones are marked in SALE_FIELD_REQUIRED. */
export const SALE_FIELDS = [
  'sale_date',
  'sale_time',
  'receipt_no',
  'line_no',
  'item_code',
  'item_name',
  'quantity',
  'unit_price',
  'discount',
  'net_amount',
  'outlet',
] as const;
export type SaleField = (typeof SALE_FIELDS)[number];
export const SALE_FIELD_REQUIRED: readonly SaleField[] = [
  'sale_date',
  'receipt_no',
  'quantity',
  'net_amount',
];

/** Which column of the file holds each field (header text). Missing fields use the SRS column name. */
export const columnMapSchema = z.partialRecord(z.enum(SALE_FIELDS), z.string().trim().max(100));
export type ColumnMap = z.infer<typeof columnMapSchema>;

/** FR-SAL-02: a CSV or Excel sales file, sent as base64. */
export const salesFileSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  /** File content, base64. */
  content: z.string().min(1, 'The file is empty'),
  columnMap: columnMapSchema.optional(),
  /** FR-SAL / SRS 8.2: save the column map under this name to reuse it next time. */
  saveMapAs: text(60),
});
export type SalesFileInput = z.input<typeof salesFileSchema>;

export type SaleRowStatus = 'new' | 'needs_mapping' | 'duplicate' | 'invalid';

export interface SalesPreviewRow {
  rowNo: number;
  status: SaleRowStatus;
  errors: string[];
  saleDate: string | null;
  receiptNo: string | null;
  itemCode: string | null;
  itemName: string | null;
  qty: string | null;
  netAmount: string | null;
  /** The food item it maps to, when known. */
  foodItem: { id: string; code: string; name: string } | null;
}

export interface SalesPreviewDto {
  fileName: string;
  headers: string[];
  /** The column map that was applied. */
  columnMap: Record<SaleField, string | null>;
  /** Required fields with no column: match them and preview again (rows are empty until then). */
  missingColumns: string[];
  counts: Record<SaleRowStatus, number> & { total: number };
  /** The first rows (up to 500), errors first. */
  rows: SalesPreviewRow[];
}

/** FR-SAL-03: sales typed in per day and item. */
export const manualSalesSchema = z.object({
  date: isoDateSchema,
  note: text(200),
  lines: z
    .array(
      z.object({
        foodItemId: z.uuid('Pick a food item'),
        qty: decimalString(3, 'Quantity').refine(
          (v) => Number(v) > 0,
          'Quantity must be greater than zero',
        ),
        netAmount: decimalString(2, 'Amount'),
      }),
    )
    .min(1, 'Add at least one item')
    .max(300),
});
export type ManualSalesInput = z.input<typeof manualSalesSchema>;

/** FR-SAL-04: map an external item code or name to a food item. */
export const itemMappingSchema = z
  .object({
    externalCode: text(80),
    externalName: text(200),
    foodItemId: z.uuid('Pick a food item'),
  })
  .refine((v) => v.externalCode || v.externalName, {
    message: 'Give the external code or name',
    path: ['externalCode'],
  });
export type ItemMappingInput = z.input<typeof itemMappingSchema>;

export const salesRunListQuerySchema = paginationQuerySchema.extend({
  source: z.enum(['api', 'csv', 'manual']).optional(),
});
export type SalesRunListQuery = z.input<typeof salesRunListQuerySchema>;

export interface SalesRunDto {
  id: string;
  number: string;
  source: SaleSource;
  status: ImportRunStatus;
  fileName: string | null;
  startedAt: string;
  finishedAt: string | null;
  createdBy: PersonRef | null;
  linesRead: number;
  imported: number;
  /** Duplicates (FR-SAL-05). */
  skipped: number;
  failed: number;
  /** Waiting for item mapping (FR-SAL-04). */
  pendingMapping: number;
  /** Lines imported with a finished-stock shortage (FR-SAL-07). */
  shortages: number;
  message: string | null;
}

export interface SalesLineDto {
  id: string;
  saleDate: string;
  saleTime: string | null;
  receiptNo: string | null;
  lineNo: number | null;
  itemCode: string | null;
  itemName: string | null;
  foodItem: { id: string; code: string; name: string; unit: string } | null;
  qty: string;
  unitPrice: string | null;
  discount: string;
  netAmount: string;
  status: 'pending_mapping' | 'posted';
  cogs: string | null;
  shortageQty: string | null;
  source: SaleSource;
}

export interface SalesRunDetailDto extends SalesRunDto {
  errorRows: { rowNo: number; errors: string[]; values: Record<string, string> }[];
  lines: SalesLineDto[];
}

/** FR-SAL-04: unmapped external items, grouped. */
export interface UnmappedItemDto {
  externalCode: string | null;
  externalName: string | null;
  lines: number;
  qty: string;
  netAmount: string;
  firstSeen: string;
}

export interface ItemMappingDto {
  id: string;
  externalCode: string | null;
  externalName: string | null;
  foodItem: FoodItemRef;
  createdBy: PersonRef | null;
  createdAt: string;
}

export interface ColumnMappingDto {
  id: string;
  name: string;
  columnMap: ColumnMap;
  updatedAt: string;
}

/** FR-SAL-01 / SRS 8.1: the connection to the sales app. */
export interface SalesSyncStatusDto {
  adapter: string;
  connected: boolean;
  lastSyncAt: string | null;
  intervalMinutes: number;
}
