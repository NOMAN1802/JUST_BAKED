import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

export interface Column<T> {
  key: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  className?: string;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  loading?: boolean;
  emptyText?: string;
  onRowClick?: (row: T) => void;
}

export const DataTable = <T,>({
  columns,
  rows,
  rowKey,
  loading,
  emptyText = 'Nothing here yet',
  onRowClick,
}: DataTableProps<T>) => (
  // `relative` keeps absolutely positioned children (sr-only headers) inside the scroll area.
  <div className="relative overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
    <table className="min-w-full divide-y divide-slate-100 text-sm">
      <thead className="bg-slate-50">
        <tr>
          {columns.map((c) => (
            <th
              key={c.key}
              scope="col"
              className={cn(
                'px-4 py-3 text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase',
                c.className,
              )}
            >
              {c.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {loading ? (
          <tr>
            <td colSpan={columns.length} className="px-4 py-10 text-center text-slate-400">
              Loading…
            </td>
          </tr>
        ) : !rows || rows.length === 0 ? (
          <tr>
            <td colSpan={columns.length} className="px-4 py-10 text-center text-slate-400">
              {emptyText}
            </td>
          </tr>
        ) : (
          rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn(
                'transition-colors',
                onRowClick && 'cursor-pointer hover:bg-brand-light/40',
              )}
            >
              {columns.map((c) => (
                <td key={c.key} className={cn('px-4 py-3 text-slate-700', c.className)}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  </div>
);
