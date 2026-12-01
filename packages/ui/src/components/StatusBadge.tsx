import { cn } from '../lib/cn';

/** Colours for every workflow status in SRS section 6. */
const STATUS_STYLES: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-500',
  saved: 'bg-slate-100 text-slate-600',
  submitted: 'bg-amber-100 text-amber-700',
  approved: 'bg-emerald-100 text-emerald-700',
  rejected: 'bg-rose-100 text-rose-700',
  reversed: 'bg-slate-200 text-slate-600',
  open: 'bg-sky-100 text-sky-700',
  closed: 'bg-slate-200 text-slate-600',
  locked: 'bg-violet-100 text-violet-700',
  provisional: 'bg-amber-50 text-amber-700',
  final: 'bg-emerald-50 text-emerald-700',
  active: 'bg-emerald-100 text-emerald-700',
  inactive: 'bg-slate-200 text-slate-500',
  resolved: 'bg-slate-100 text-slate-500',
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
        STATUS_STYLES[key] ?? 'bg-slate-100 text-slate-500',
        className,
      )}
    >
      {key.replaceAll('_', ' ')}
    </span>
  );
};
