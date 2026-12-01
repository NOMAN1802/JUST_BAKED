import { SETTING_DEFAULTS, type SettingKey } from '@jb/contracts';
import { db } from './prisma';

/** Reads a setting, falling back to its default (FR-SET-11). */
export const getSetting = async <K extends SettingKey>(
  key: K,
): Promise<(typeof SETTING_DEFAULTS)[K]> => {
  const row = await db().setting.findUnique({ where: { key } });
  return (row?.value as (typeof SETTING_DEFAULTS)[K] | undefined) ?? SETTING_DEFAULTS[key];
};
