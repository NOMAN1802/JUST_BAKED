import { z } from 'zod';
import { isoDateSchema } from './common';
import { decimalString } from './master';
import type { PersonRef } from './purchases';

/** A calendar month, `YYYY-MM` (Asia/Dhaka). */
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use a month like 2026-11');

/**
 * FR-CST-03 / BR-08: spread the month's monthly-amount extra costs over its approved productions.
 * Amounts default to each cost type's default value; the Admin can enter the real figure.
 */
export const monthEndRunSchema = z.object({
  month: monthSchema,
  amounts: z
    .array(z.object({ extraCostTypeId: z.uuid(), amount: decimalString(2, 'Amount') }))
    .default([]),
});
export type MonthEndRunInput = z.input<typeof monthEndRunSchema>;

export interface MonthlySpreadDto {
  id: string;
  month: string;
  extraCostType: { id: string; name: string };
  amount: string;
  /** Total material cost of the productions it was spread over. */
  basisTotal: string;
  productionCount: number;
  /** Amount with no production to carry it (no approved production in its sections that month). */
  unallocated: string;
  runBy: PersonRef | null;
  runAt: string;
}

/** Monthly cost types and whether each month has been spread. */
export interface MonthEndStatusDto {
  month: string;
  types: {
    id: string;
    name: string;
    defaultValue: string;
    sections: string[];
    spread: MonthlySpreadDto | null;
  }[];
}

export const COST_GROUPS = ['item', 'section', 'kitchen', 'day', 'month'] as const;
export type CostGroup = (typeof COST_GROUPS)[number];

export const costBreakdownQuerySchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  groupBy: z.enum(COST_GROUPS).default('item'),
  foodItemId: z.uuid().optional(),
  sectionId: z.uuid().optional(),
  kitchenId: z.uuid().optional(),
});
export type CostBreakdownQuery = z.input<typeof costBreakdownQuerySchema>;

/** FR-CST-04 / PRD Part D: cost step by step, from the price paid to the piece that leaves the kitchen. */
export interface CostBreakdownRow {
  key: string;
  label: string;
  /** Set when grouped by item. */
  unit: string | null;
  productions: number;
  /** Productions whose oil share is still pending (FR-CST-02). */
  provisional: number;
  output: string | null;
  /** Step 1: price paid for the raw materials used, and the purchase charges on top. */
  purchasePrice: string;
  purchaseCharges: string;
  /** Step 3: production cost in parts (FR-CST-01). */
  materialCost: string;
  preparedItemCost: string;
  oilCost: string;
  extraCost: string;
  /** Monthly amounts already spread (part of extraCost). */
  monthlyCost: string;
  /** FR-CST-03: estimated monthly share for months not yet spread (not part of total). */
  monthlyEstimate: string;
  totalCost: string;
  /** Step 4: total ÷ output; only when grouped by item. */
  unitCost: string | null;
  /** Step 5 (BR-11): leftovers thrown away or eaten by staff, at cost. */
  wasteCost: string;
  staffMealCost: string;
  /** Step 6 (BR-09/10): net sales, cost of goods sold (finished lots FIFO) and gross margin. */
  sales: string | null;
  cogs: string | null;
  margin: string | null;
  marginPct: string | null;
}

export interface CostBreakdownDto {
  from: string;
  to: string;
  groupBy: CostGroup;
  rows: CostBreakdownRow[];
  totals: Omit<CostBreakdownRow, 'key' | 'label' | 'unit' | 'output' | 'unitCost'>;
}

export const varianceQuerySchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  foodItemId: z.uuid().optional(),
  kitchenId: z.uuid().optional(),
});
export type VarianceQuery = z.input<typeof varianceQuerySchema>;

/** FR-CST-05: actual cost vs recipe estimate, and actual vs expected output, per production. */
export interface VarianceRow {
  production: { id: string; number: string; date: string };
  foodItem: { id: string; code: string; name: string; unit: string };
  kitchen: string;
  estimatedCost: string | null;
  totalCost: string;
  costVariance: string | null;
  costVariancePct: string | null;
  plannedOutput: string;
  actualOutput: string;
  outputVariance: string;
  yieldPct: string | null;
  costStatus: string | null;
}
