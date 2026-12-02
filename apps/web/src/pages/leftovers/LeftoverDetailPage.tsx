import { ArrowLeft, Check, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button, PageHeader, StatusBadge, formatDate, formatDateTime, formatMoney } from '@jb/ui';
import { ReasonModal } from '@/components/ReasonModal';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage } from '@/lib/apiError';
import { fmtQty } from '@/lib/num';
import { useGetLeftoverQuery, useLeftoverActionMutation } from '@/services/oilApi';
import { EFFECT_LABEL } from './leftoverText';

/** FR-LFT-06: one leftover entry, with approval when it is above the value limit. */
export const LeftoverDetailPage = () => {
  const { id } = useParams();
  const { user, can } = usePermissions();
  const { data: l, isLoading, error } = useGetLeftoverQuery(id!);
  const [act, state] = useLeftoverActionMutation();
  const [rejecting, setRejecting] = useState(false);
  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>;
  if (!l) return <p className="text-sm text-danger">{errorMessage(error, 'Leftover not found')}</p>;
  const canDecide =
    l.status === 'submitted' &&
    can('leftovers:approve') &&
    (l.createdBy.id !== user?.id || user?.role.code === 'admin');

  const run = async (action: 'approve' | 'reject', reason?: string) => {
    try {
      await act({ id: l.id, action, reason }).unwrap();
      toast.success(action === 'approve' ? 'Approved; finished stock updated' : 'Rejected');
      setRejecting(false);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const row = (label: string, value: React.ReactNode) => (
    <p className="flex justify-between gap-4 py-1.5 text-slate-600">
      <span>{label}</span>
      <span className="text-right font-semibold text-slate-900">{value}</span>
    </p>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link
        to="/leftovers"
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> Leftovers
      </Link>
      <PageHeader
        title={`${l.foodItem.name} · ${l.number}`}
        description={`${formatDate(l.date)} · ${l.kitchen.name}`}
      />
      <section className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
        {row('Status', <StatusBadge status={l.status} />)}
        {row('Quantity', fmtQty(l.qty, l.foodItem.unit))}
        {row(
          'What happened',
          l.action.name === EFFECT_LABEL[l.action.effect] ||
            l.action.name.toLowerCase() === l.action.effect.replace(/_/g, ' ')
            ? l.action.name
            : `${l.action.name} (${EFFECT_LABEL[l.action.effect]})`,
        )}
        {l.convertTo &&
          row(
            'Became',
            `${fmtQty(l.convertTo.qty, l.convertTo.item.unit)} of ${l.convertTo.item.name}`,
          )}
        {row(l.posted ? 'Cost' : 'Estimated cost', formatMoney(l.cost))}
        {row(
          'Stock moved',
          l.posted
            ? 'Yes'
            : l.action.effect === 'keep_in_stock'
              ? 'No (stays in finished stock)'
              : 'After approval',
        )}
        {row('Entered by', `${l.createdBy.name} · ${formatDateTime(l.createdAt)}`)}
        {l.approvedBy &&
          row('Approved by', `${l.approvedBy.name} · ${formatDateTime(l.approvedAt!)}`)}
        {l.rejectionReason && row('Rejected', `“${l.rejectionReason}”`)}
        {l.note && row('Note', l.note)}
      </section>
      {canDecide && (
        <div className="flex justify-end gap-3">
          <Button
            variant="secondary"
            icon={<X className="h-4 w-4" />}
            onClick={() => setRejecting(true)}
          >
            Reject
          </Button>
          <Button
            icon={<Check className="h-4 w-4" />}
            loading={state.isLoading}
            onClick={() => void run('approve')}
          >
            Approve
          </Button>
        </div>
      )}
      <ReasonModal
        open={rejecting}
        title={`Reject ${l.number}`}
        description="Nothing leaves finished stock."
        confirmLabel="Reject"
        danger
        loading={state.isLoading}
        onClose={() => setRejecting(false)}
        onConfirm={(reason) => void run('reject', reason)}
      />
    </div>
  );
};
