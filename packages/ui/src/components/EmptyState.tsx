import type { ReactNode } from 'react';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
}

export const EmptyState = ({ title, description, icon }: EmptyStateProps) => (
  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong bg-surface px-6 py-16 text-center">
    {icon && <div className="mb-3 text-fg-subtle">{icon}</div>}
    <p className="text-sm font-semibold text-fg-2">{title}</p>
    {description && <p className="mt-1 max-w-md text-sm text-fg-muted">{description}</p>}
  </div>
);
