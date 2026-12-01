/** Business dates are Asia/Dhaka calendar days (SRS 2.4), stored as SQL DATE. */
export const todayDhaka = (now = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(now);

/** 'YYYY-MM-DD' → Date for a DATE column. */
export const toDate = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);

/** DATE column → 'YYYY-MM-DD'. */
export const isoDate = (d: Date): string => d.toISOString().slice(0, 10);

/** Whole days from `iso` to today (Dhaka); negative when `iso` is in the future. */
export const daysAgo = (iso: string, now = new Date()): number =>
  Math.round((toDate(todayDhaka(now)).getTime() - toDate(iso).getTime()) / 86_400_000);
