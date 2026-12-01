import { SETTING_DEFAULTS, type SettingKey, type Settings } from '@jb/contracts';
import { db } from './prisma';

/** Reads a setting, falling back to its default (FR-SET-11). */
export const getSetting = async <K extends SettingKey>(
  key: K,
): Promise<(typeof SETTING_DEFAULTS)[K]> => {
  const row = await db().setting.findUnique({ where: { key } });
  return (row?.value as (typeof SETTING_DEFAULTS)[K] | undefined) ?? SETTING_DEFAULTS[key];
};

/** Every setting, defaults filled in. */
export const getAllSettings = async (): Promise<Settings> => {
  const rows = await db().setting.findMany();
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(
    (Object.keys(SETTING_DEFAULTS) as SettingKey[]).map((k) => [
      k,
      stored[k] ?? SETTING_DEFAULTS[k],
    ]),
  ) as Settings;
};
