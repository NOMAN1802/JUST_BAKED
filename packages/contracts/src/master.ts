import { z } from 'zod';
import { paginationQuerySchema, partialWithoutDefaults } from './common';
import { CHARGE_METHODS, LEFTOVER_EFFECTS, UNIT_DIMENSIONS } from './domain';

// ───────── shared field helpers ─────────

const name = z.string().trim().min(1, 'Name is required').max(120);
const code = z
  .string()
  .trim()
  .toUpperCase()
  .min(1, 'Code is required')
  .max(30)
  .regex(/^[A-Z0-9._-]+$/, 'Use letters, numbers, dot, dash or underscore');

/** Empty text becomes null. */
const optionalText = (max = 300) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max).nullable().optional(),
  );

const requiredId = (label: string) => z.uuid(`Pick a ${label}`);

/**
 * A non-negative decimal sent as a string (exact; no float rounding). Numbers are accepted too.
 * `dp` is the maximum number of decimals.
 */
export const decimalString = (dp: number, label = 'Value') =>
  z.preprocess(
    (v) => (typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : v),
    z
      .string()
      .regex(
        new RegExp(`^\\d+(\\.\\d{1,${dp}})?$`),
        `${label} must be a number with at most ${dp} decimals`,
      ),
  );
const optionalDecimal = (dp: number, label?: string) =>
  z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    decimalString(dp, label).nullable(),
  );

const updateOf = <T extends z.ZodRawShape>(schema: z.ZodObject<T>) =>
  partialWithoutDefaults(schema).extend({ active: z.boolean().optional() });

export const masterListQuerySchema = paginationQuerySchema.extend({
  active: z.enum(['true', 'false']).optional(),
  /** `true` returns every row without paging (add active=true for pickers). */
  all: z.enum(['true', 'false']).optional(),
});
export type MasterListQuery = z.input<typeof masterListQuerySchema>;

interface Base {
  id: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface Ref {
  id: string;
  name: string;
}

// ───────── organisation (FR-SET-01) ─────────

export const branchSchema = z.object({ code, name });
export const storeSchema = z.object({ code, name, branchId: requiredId('branch') });
export const kitchenSchema = z.object({ code, name, branchId: requiredId('branch') });
export interface BranchDto extends Base {
  code: string;
  name: string;
}
export interface StoreDto extends BranchDto {
  branch: Ref;
}
export type KitchenDto = StoreDto;

// ───────── simple lists (FR-SET-02, 04, 09, 10) ─────────

export const namedSchema = z.object({ name });
export interface NamedDto extends Base {
  name: string;
}

export const leftoverActionSchema = z.object({
  name,
  effect: z.enum(LEFTOVER_EFFECTS, 'Pick an effect'),
});
export interface LeftoverActionDto extends NamedDto {
  effect: (typeof LEFTOVER_EFFECTS)[number];
}

export const ADJUSTMENT_REASON_SCOPES = ['damage', 'count', 'both'] as const;
export const adjustmentReasonSchema = z.object({
  name,
  appliesTo: z.enum(ADJUSTMENT_REASON_SCOPES).default('both'),
});
export interface AdjustmentReasonDto extends NamedDto {
  appliesTo: (typeof ADJUSTMENT_REASON_SCOPES)[number];
}

// ───────── units (FR-SET-03) ─────────

export const unitSchema = z.object({
  name,
  symbol: z.string().trim().min(1, 'Symbol is required').max(12),
  dimension: z.enum(UNIT_DIMENSIONS, 'Pick weight, volume or count'),
  factor: decimalString(6, 'Factor').refine(
    (v) => Number(v) > 0,
    'Factor must be greater than zero',
  ),
});
export interface UnitDto extends Base {
  name: string;
  symbol: string;
  dimension: (typeof UNIT_DIMENSIONS)[number];
  factor: string;
}

// ───────── materials (FR-SET-05) ─────────

export const materialSchema = z.object({
  code,
  name,
  categoryId: requiredId('category'),
  baseUnitId: requiredId('base unit'),
  purchaseUnitIds: z.array(z.uuid()).default([]),
  standardPrice: decimalString(4, 'Standard price').default('0'),
  lowStockLimit: decimalString(3, 'Low-stock limit').default('0'),
  isReusable: z.boolean().default(false),
  countToWeightFactor: optionalDecimal(6, 'Kg per piece').optional(),
});
export interface MaterialDto extends Base {
  code: string;
  name: string;
  category: Ref;
  baseUnit: { id: string; name: string; symbol: string; dimension: string };
  purchaseUnits: { id: string; symbol: string }[];
  standardPrice: string;
  lowStockLimit: string;
  isReusable: boolean;
  countToWeightFactor: string | null;
}

// ───────── suppliers (FR-SET-06) ─────────

export const supplierSchema = z.object({
  name,
  contactPerson: optionalText(120),
  phone: optionalText(40),
  email: z.preprocess(
    (v) => (v === '' ? null : v),
    z.email('Enter a valid email').trim().toLowerCase().nullable().optional(),
  ),
  address: optionalText(300),
  materialIds: z.array(z.uuid()).default([]),
});
export interface SupplierDto extends Base {
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  materials: { id: string; code: string; name: string }[];
}

// ───────── food items (FR-SET-07) ─────────

export const foodItemSchema = z.object({
  code,
  name,
  categoryId: requiredId('category'),
  sectionId: requiredId('section'),
  unitId: requiredId('unit'),
  weightPerUnitKg: optionalDecimal(4, 'Weight per unit').optional(),
  isPrepared: z.boolean().default(false),
  lowStockLimit: optionalDecimal(3, 'Low-stock limit').optional(),
});
export interface FoodItemDto extends Base {
  code: string;
  name: string;
  category: Ref;
  section: Ref;
  unit: { id: string; name: string; symbol: string };
  weightPerUnitKg: string | null;
  isPrepared: boolean;
  lowStockLimit: string | null;
}

// ───────── extra cost types (FR-SET-08) ─────────

export const extraCostTypeSchema = z.object({
  name,
  chargeMethod: z.enum(CHARGE_METHODS, 'Pick how it is charged'),
  defaultValue: decimalString(4, 'Default value').default('0'),
  sectionIds: z.array(z.uuid()).default([]),
});
export interface ExtraCostTypeDto extends Base {
  name: string;
  chargeMethod: (typeof CHARGE_METHODS)[number];
  defaultValue: string;
  sections: Ref[];
}

export const CHARGE_METHOD_LABELS: Record<(typeof CHARGE_METHODS)[number], string> = {
  fixed_per_batch: 'Fixed amount per batch',
  percent_of_material: 'Percent of material cost',
  monthly_spread: 'Monthly amount, spread over production',
};

export const LEFTOVER_EFFECT_LABELS: Record<(typeof LEFTOVER_EFFECTS)[number], string> = {
  keep_in_stock: 'Stays in finished stock',
  convert_to_item: 'Turned into another item',
  staff_meal: 'Staff meal (cost recorded)',
  waste: 'Waste (cost recorded)',
};

// ───────── registry ─────────

/** Every master list, its URL segment and the permission module guarding it (SRS 4.12). */
export const MASTER_RESOURCES = {
  branches: { label: 'Branches', module: 'settings', create: branchSchema },
  stores: { label: 'Stores', module: 'settings', create: storeSchema },
  kitchens: { label: 'Kitchens', module: 'settings', create: kitchenSchema },
  sections: { label: 'Sections', module: 'masterData', create: namedSchema },
  units: { label: 'Units', module: 'masterData', create: unitSchema },
  'material-categories': {
    label: 'Material categories',
    module: 'masterData',
    create: namedSchema,
  },
  'item-categories': { label: 'Food item categories', module: 'masterData', create: namedSchema },
  materials: { label: 'Raw materials', module: 'masterData', create: materialSchema },
  suppliers: { label: 'Suppliers', module: 'masterData', create: supplierSchema },
  'food-items': { label: 'Food items', module: 'masterData', create: foodItemSchema },
  'extra-cost-types': {
    label: 'Extra cost types',
    module: 'masterData',
    create: extraCostTypeSchema,
  },
  'leftover-actions': {
    label: 'Leftover actions',
    module: 'masterData',
    create: leftoverActionSchema,
  },
  'adjustment-reasons': {
    label: 'Damage & adjustment reasons',
    module: 'masterData',
    create: adjustmentReasonSchema,
  },
} as const;

export type MasterResourceKey = keyof typeof MASTER_RESOURCES;

export const masterUpdateSchema = <K extends MasterResourceKey>(key: K) =>
  updateOf(MASTER_RESOURCES[key].create);

/** Result of an Excel import (FR-SET-12). */
export interface ImportResult {
  dryRun: boolean;
  rows: number;
  created: number;
  updated: number;
  errors: { row: number; messages: string[] }[];
}
