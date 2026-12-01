const bdt = new Intl.NumberFormat('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Formats a money value (number or decimal string) as `৳1,234.50`. */
export const formatMoney = (value: number | string): string => `৳${bdt.format(Number(value))}`;

/** Formats an ISO date (`YYYY-MM-DD` or full ISO) as `DD/MM/YYYY` in Asia/Dhaka. */
export const formatDate = (value: string | Date): string =>
  new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Dhaka',
  }).format(typeof value === 'string' ? new Date(value) : value);

/** Formats a timestamp as `DD/MM/YYYY HH:mm` in Asia/Dhaka. */
export const formatDateTime = (value: string | Date): string =>
  new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Dhaka',
  })
    .format(typeof value === 'string' ? new Date(value) : value)
    .replace(',', '');
