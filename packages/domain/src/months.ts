/**
 * Calendar months in Asia/Dhaka (UTC+6, no daylight saving), for month-end spreading (FR-CST-03).
 * Pure functions on ISO strings; no business data.
 */
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

/** `YYYY-MM` of a moment in Dhaka. */
export const monthOf = (at: Date): string =>
  new Date(at.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 7);

/** The month before `YYYY-MM`. */
export const previousMonth = (month: string): string => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

/** First and last day of a month as ISO dates. */
export const monthRange = (month: string): { from: string; to: string } => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
};

/** Whether a month has fully ended in Dhaka at `now`. */
export const monthHasEnded = (month: string, now: Date): boolean => monthOf(now) > month;

/**
 * Next month-end run: the 1st of the next month at `hour:minute` Dhaka time, after `now`.
 */
export const nextMonthStartRun = (now: Date, hour = 0, minute = 30): Date => {
  const local = new Date(now.getTime() + DHAKA_OFFSET_MS);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const at = (yy: number, mm: number) =>
    new Date(Date.UTC(yy, mm, 1, hour, minute) - DHAKA_OFFSET_MS);
  const thisMonth = at(y, m);
  return thisMonth.getTime() > now.getTime() ? thisMonth : at(y, m + 1);
};
