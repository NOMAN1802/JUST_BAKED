import type { LeftoverEffect } from '@jb/contracts';

export const EFFECT_LABEL: Record<LeftoverEffect, string> = {
  keep_in_stock: 'Kept for tomorrow',
  convert_to_item: 'Turned into another item',
  staff_meal: 'Staff meal',
  waste: 'Waste',
};

export const EFFECT_TONE: Record<LeftoverEffect, string> = {
  keep_in_stock: 'bg-surface-3 text-fg-2',
  convert_to_item: 'bg-sky-50 text-sky-700',
  staff_meal: 'bg-amber-50 text-amber-700',
  waste: 'bg-rose-50 text-rose-700',
};
