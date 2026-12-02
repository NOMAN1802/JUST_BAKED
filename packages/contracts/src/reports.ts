import { z } from 'zod';
import { isoDateSchema } from './common';
import { COST_GROUPS, type CostGroup } from './costing';
import type { StockAlertDto } from './stock';

/** SRS 4.12: report access is by category (Manager: stock + production; Store keeper: stock). */
export const REPORT_CATEGORIES = ['purchase', 'stock', 'production', 'costing', 'sales'] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export interface ReportDefinitionDto {
  key: string;
  title: string;
  description: string;
  category: ReportCategory;
  /** Ignores the date range (a snapshot of now). */
  dateless?: boolean;
  /** Takes a "group by" choice. */
  grouped?: boolean;
}

/** FR-RPT-08: every report filters by date range, branch, kitchen and section. */
export const reportQuerySchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  branchId: z.uuid().optional(),
  kitchenId: z.uuid().optional(),
  sectionId: z.uuid().optional(),
  groupBy: z.enum(COST_GROUPS).optional(),
});
export type ReportQuery = z.infer<typeof reportQuerySchema>;

export type ReportCell = string | number | null;

export interface ReportResultDto {
  definition: ReportDefinitionDto;
  filters: { label: string; value: string }[];
  columns: {
    key: string;
    label: string;
    kind?: 'text' | 'qty' | 'money' | 'rate' | 'pct' | 'date' | 'int';
  }[];
  rows: Record<string, ReportCell>[];
  totals: Record<string, ReportCell> | null;
}

export const dashboardQuerySchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  branchId: z.uuid().optional(),
  kitchenId: z.uuid().optional(),
  sectionId: z.uuid().optional(),
});
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

/** FR-DSH-02: the number cards, for a period. */
export interface DashboardCards {
  purchase: string;
  productionCost: string;
  sales: string;
  grossMargin: string | null;
  marginPct: string | null;
  wasteCost: string;
}

/** FR-DSH-01..04: the Admin dashboard. */
export interface DashboardDto {
  from: string;
  to: string;
  today: DashboardCards;
  period: DashboardCards;
  /** Materials plus finished food, now. */
  stockValue: { materials: string; finished: string };
  /** One point per day of the period. */
  daily: {
    date: string;
    sales: string;
    productionCost: string;
    margin: string;
    waste: string;
    staffMeal: string;
  }[];
  purchaseByCategory: { label: string; value: string }[];
  purchaseBySupplier: { label: string; value: string }[];
  productionBySection: { label: string; value: string }[];
  /** Items by gross margin in the period (FR-DSH-03). */
  topItems: { label: string; sales: string; margin: string; marginPct: string | null }[];
  bottomItems: { label: string; sales: string; margin: string; marginPct: string | null }[];
  /** FR-DSH-04 */
  alerts: {
    stock: StockAlertDto[];
    pendingApprovals: number;
    unmappedSales: number;
    oldOilBatches: { id: string; number: string; date: string; material: string }[];
  };
}

export type { CostGroup };
