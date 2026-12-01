/** Shared input styles for text inputs and selects. */
export const inputClass = (hasError?: boolean) =>
  [
    'block h-10 w-full rounded-lg border bg-white px-3 text-sm text-slate-900 shadow-sm transition placeholder:text-slate-400',
    'focus:ring-4 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500',
    hasError
      ? 'border-danger focus:ring-danger/20'
      : 'border-slate-300 focus:border-brand focus:ring-brand/20',
  ].join(' ');
