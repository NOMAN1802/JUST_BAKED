import type { Db } from './prisma';

/**
 * Next gapless number for a series (PUR-000001, P-000001). Runs inside the caller's transaction;
 * the counter row stays locked until it commits, so two transactions never get the same number.
 */
export const nextNumber = async (
  tx: Db,
  series: string,
  prefix: string,
  width = 6,
): Promise<string> => {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO counters (key, value) VALUES (${series}, 1)
    ON CONFLICT (key) DO UPDATE SET value = counters.value + 1
    RETURNING value`;
  return `${prefix}${String(rows[0]!.value).padStart(width, '0')}`;
};
