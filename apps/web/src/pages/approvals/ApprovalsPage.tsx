import { AlertTriangle, ChevronRight, ClipboardCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState, PageHeader, formatDate, formatDateTime, formatMoney } from '@jb/ui';
import { useApprovalsQuery } from '@/services/stockApi';

const KIND = {
  purchase: 'Purchase',
  damage: 'Damage',
  count: 'Stock count',
  production: 'Production',
  oil_batch: 'Oil batch',
  oil_top_up: 'Oil top-up',
  oil_close: 'Oil discard',
  leftover: 'Leftover',
} as const;

/** Everything waiting for this user's approval (SRS 6), oldest first. */
export const ApprovalsPage = () => {
  const { data, isLoading } = useApprovalsQuery(undefined, { pollingInterval: 60_000 });
  return (
    <>
      <PageHeader
        title="Approvals"
        description="Stock changes only when a record is approved. Approver and creator must be different people."
      />
      {isLoading && <p className="text-sm text-slate-400">Loading…</p>}
      {data?.length === 0 && (
        <EmptyState
          icon={<ClipboardCheck className="h-8 w-8" />}
          title="Nothing waiting"
          description="You are all caught up."
        />
      )}
      <ul className="space-y-2">
        {data?.map((i) => (
          <li key={i.id}>
            <Link
              to={i.link}
              className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand hover:shadow-card"
            >
              <span className="w-24 shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-center text-xs font-semibold text-slate-600">
                {KIND[i.kind]}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900">
                  <span className="font-mono text-sm">{i.number}</span> · {i.summary}
                </p>
                <p className="text-xs text-slate-500">
                  {formatDate(i.date)} · sent by {i.createdBy.name} {formatDateTime(i.submittedAt)}
                  {i.own && ' · you entered this, so another approver must decide'}
                </p>
              </div>
              {i.flags > 0 && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                  <AlertTriangle className="h-4 w-4" /> {i.flags} price{i.flags > 1 ? 's' : ''} to
                  check
                </span>
              )}
              {i.amount && (
                <span className="font-semibold text-slate-900">{formatMoney(i.amount)}</span>
              )}
              <ChevronRight className="h-5 w-5 text-slate-300" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
};
