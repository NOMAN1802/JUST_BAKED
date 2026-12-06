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
  /** A small chart on the right, such as a `Sparkline` of the same figure over the period. */
  chart?: ReactNode;
}

export const StatCard = ({
  label,
  value,
  icon,
  accent = 'bg-brand-light text-brand-fg',
  subtitle,
  trend,
  chart,
}: StatCardProps) => (
  <div className="rounded-xl bg-surface p-5 shadow-card">
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="text-sm text-fg-muted">{label}</p>
          {trend && (
            <span
              className={cn(
                'text-xs font-semibold',
                trend.isPositive === false ? 'text-danger' : 'text-success',
              )}
            >
              {trend.isPositive === false ? '' : '+'}
              {trend.value}%
            </span>
          )}
        </div>
        <p className="mt-1.5 text-2xl leading-snug font-bold text-fg">{value}</p>
        {subtitle && <span className="mt-1 block text-xs text-fg-muted">{subtitle}</span>}
      </div>
      {chart && <div className="shrink-0">{chart}</div>}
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
