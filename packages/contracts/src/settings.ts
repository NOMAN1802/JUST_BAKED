import { z } from 'zod';
import { OIL_SPLIT_METHODS } from './domain';

/** Setting keys and their defaults (FR-SET-11 and the configurable limits in the SRS). */
export const SETTING_DEFAULTS = {
  'company.name': 'Just Baked',
  /** Logo as a data URL (PNG, JPEG or SVG, max ~200 KB); null until the client provides one. */
  'company.logo': null as string | null,
  'session.idleMinutes': 30,
  'auth.maxFailedLogins': 5,
  'auth.lockMinutes': 15,
  /** FR-OIL-06 */
  'oil.defaultSplitMethod': 'output_weight' as (typeof OIL_SPLIT_METHODS)[number],
  /** FR-OIL-07 */
  'oil.reminderDays': 7,
  /** FR-PRD-03 */
  'production.varianceReasonPct': 5,
  /** FR-PUR-07 */
  'purchase.priceVariancePct': 10,
  /** FR-LFT-06: leftover entries above this value (৳) need approval. */
  'leftover.approvalValue': 1000,
  /** BR-15 */
  'transaction.maxBackdateDays': 3,
  /** FR-SAL-01: how often the worker pulls sales from the sales app. */
  'sales.syncMinutes': 60,
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;
export type Settings = {
  -readonly [K in SettingKey]: (typeof SETTING_DEFAULTS)[K] extends string | null
    ? (typeof SETTING_DEFAULTS)[K]
    : number;
};

/** Fixed for Release 1 (SRS 2.4); shown read-only on the settings screen. */
export const FIXED_LOCALE_SETTINGS = {
  currency: 'BDT (৳)',
  timeZone: 'Asia/Dhaka',
  dateFormat: 'DD/MM/YYYY',
} as const;

const LOGO_MAX_CHARS = 280_000; // ~200 KB of image as base64

/** A number between min and max, with plain-English messages. */
const between = (min: number, max?: number, whole = true) => {
  let n = z.coerce.number('Enter a number');
  if (whole) n = n.int('Use a whole number');
  n = n.min(min, `Must be at least ${min}`);
  return max === undefined ? n : n.max(max, `Must be at most ${max}`);
};
const int = (min: number, max: number) => between(min, max);

export const settingsUpdateSchema = z
  .object({
    'company.name': z.string().trim().min(1, 'Company name is required').max(120),
    'company.logo': z
      .string()
      .regex(/^data:image\/(png|jpeg|svg\+xml);base64,/, 'Logo must be a PNG, JPEG or SVG image')
      .max(LOGO_MAX_CHARS, 'Logo must be under 200 KB')
      .nullable(),
    'session.idleMinutes': int(5, 480),
    'auth.maxFailedLogins': int(3, 20),
    'auth.lockMinutes': int(1, 1440),
    'oil.defaultSplitMethod': z.enum(OIL_SPLIT_METHODS),
    'oil.reminderDays': int(1, 60),
    'production.varianceReasonPct': between(0, 100, false),
    'purchase.priceVariancePct': between(0, 1000, false),
    'leftover.approvalValue': between(0, undefined, false),
    'transaction.maxBackdateDays': int(0, 60),
    'sales.syncMinutes': int(5, 1440),
  })
  .partial();
export type SettingsUpdate = z.input<typeof settingsUpdateSchema>;

/** What every signed-in user may read (company name and logo for the shell and reports). */
export interface Branding {
  companyName: string;
  logo: string | null;
}
