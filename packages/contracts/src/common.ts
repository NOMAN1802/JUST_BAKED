import { z } from 'zod';

/** Database IDs are UUID strings. */
export const idSchema = z.uuid();
export type Id = z.infer<typeof idSchema>;

/**
 * Money and quantities travel over the wire as decimal strings so no precision is lost
 * (SRS 2.4: quantities to 3 decimals, money to 2 decimals).
 */
export const moneySchema = z
  .string()
  .regex(/^-?\d+(\.\d{1,2})?$/, 'Money must have at most 2 decimals');
export const qtySchema = z
  .string()
  .regex(/^-?\d+(\.\d{1,3})?$/, 'Quantity must have at most 3 decimals');

/** Dates are exchanged as ISO `YYYY-MM-DD`; the UI shows `DD/MM/YYYY` (SRS 2.4). */
export const isoDateSchema = z.iso.date();

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(25),
  search: z.string().trim().optional(),
  sort: z.string().optional(),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccess<T> {
  success: true;
  message?: string;
  data: T;
  meta?: PageMeta;
}

export interface ApiError {
  success: false;
  message: string;
  errors?: { path: string; message: string }[];
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

export const APP_LOCALE = {
  currency: 'BDT',
  currencySymbol: '৳',
  timeZone: 'Asia/Dhaka',
  dateFormat: 'DD/MM/YYYY',
} as const;

/**
 * Update schema: every field optional and WITHOUT its create-time default, so a PATCH that leaves a
 * field out never resets it. (zod keeps defaults under `.partial()`, which would silently overwrite
 * data, e.g. wipe a role's permissions when only its name is changed.)
 */
export const partialWithoutDefaults = <T extends z.ZodRawShape>(schema: z.ZodObject<T>) => {
  const shape = Object.fromEntries(
    Object.entries(schema.shape).map(([k, s]) => [
      k,
      (s instanceof z.ZodDefault ? (s.unwrap() as z.ZodType) : (s as z.ZodType)).optional(),
    ]),
  );
  return z.object(shape) as unknown as z.ZodObject<{ [K in keyof T]: z.ZodOptional<T[K]> }>;
};
