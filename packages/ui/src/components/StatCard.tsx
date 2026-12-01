import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

export interface StatCardProps {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  /** Tailwind classes for the icon chip background. */
  accent?: string;
  subtitle?: string;
  trend?: { value: number; isPositive?: boolean };
}

export const StatCard = ({
  label,
  value,
  icon,
  accent = 'bg-brand-light text-brand',
  subtitle,
  trend,
}: StatCardProps) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
          {trend && (
            <span
              className={cn(
                'text-[10px] font-semibold',
                trend.isPositive === false ? 'text-danger' : 'text-success',
              )}
            >
              {trend.isPositive === false ? '' : '+'}
              {trend.value}%
            </span>
          )}
        </div>
        <p className="mt-2 text-xl font-bold leading-snug text-slate-900">{value}</p>
        {subtitle && <span className="mt-1 block text-xs text-slate-400">{subtitle}</span>}
      </div>
      {icon && (
        <span
          className={cn(
            'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl',
            accent,
          )}
        >
          {icon}
        </span>
      )}
    </div>
  </div>
);
