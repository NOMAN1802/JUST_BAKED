/** Shared input styles for text inputs and selects. */
export const inputClass = (hasError?: boolean) =>
  [
    'block h-10 w-full rounded-lg border bg-surface px-3 text-sm text-fg shadow-sm transition placeholder:text-fg-subtle',
    'focus:ring-4 focus:outline-none disabled:bg-surface-2 disabled:text-fg-muted',
    hasError
      ? 'border-danger focus:ring-danger/20'
      : 'border-line-strong focus:border-brand focus:ring-brand/20',
  ].join(' ');
