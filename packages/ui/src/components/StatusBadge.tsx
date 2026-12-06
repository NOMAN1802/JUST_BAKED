import { cn } from '../lib/cn';

/** Colours for every workflow status in SRS section 6. */
const STATUS_STYLES: Record<string, string> = {
  draft: 'bg-surface-3 text-fg-muted',
  saved: 'bg-surface-3 text-fg-2',
  submitted: 'bg-amber-100 text-amber-700',
  approved: 'bg-emerald-100 text-emerald-700',
  rejected: 'bg-rose-100 text-rose-700',
  reversed: 'bg-surface-4 text-fg-2',
  open: 'bg-sky-100 text-sky-700',
  closed: 'bg-surface-4 text-fg-2',
  locked: 'bg-violet-100 text-violet-700',
  provisional: 'bg-amber-50 text-amber-700',
  final: 'bg-emerald-50 text-emerald-700',
  active: 'bg-emerald-100 text-emerald-700',
  inactive: 'bg-surface-4 text-fg-muted',
  resolved: 'bg-surface-3 text-fg-muted',
  running: 'bg-sky-100 text-sky-700',
  completed: 'bg-emerald-100 text-emerald-700',
  completed_with_errors: 'bg-amber-100 text-amber-700',
  failed: 'bg-rose-100 text-rose-700',
};

export const StatusBadge = ({ status, className }: { status: string; className?: string }) => {
  const key = status.toLowerCase();
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-3 py-1 text-xs font-semibold capitalize',
        STATUS_STYLES[key] ?? 'bg-surface-3 text-fg-muted',
        className,
      )}
    >
      {key.replaceAll('_', ' ')}
    </span>
  );
};
