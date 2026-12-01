import { ArrowLeft, Check, Pencil, Send, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { AdjustmentType } from '@jb/contracts';
import { Button, PageHeader, formatDate, formatMoney } from '@jb/ui';
import { ReasonModal } from '@/components/ReasonModal';
import { WorkflowPanel } from '@/components/WorkflowPanel';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage } from '@/lib/apiError';
import { D, fmtQty, fmtSignedQty } from '@/lib/num';
import {
  useAdjustmentActionMutation,
  useDeleteAdjustmentMutation,
  useGetAdjustmentQuery,
} from '@/services/stockApi';
import { ADJUSTMENT_TEXT } from './adjustmentText';

export const AdjustmentDetailPage = ({ type }: { type: AdjustmentType }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, can } = usePermissions();
  const { data: a, isLoading, error } = useGetAdjustmentQuery(id!);
  const [act, actState] = useAdjustmentActionMutation();
  const [remove] = useDeleteAdjustmentMutation();
  const [rejecting, setRejecting] = useState(false);
  const text = ADJUSTMENT_TEXT[type];

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>;
  if (!a) return <p className="text-sm text-danger">{errorMessage(error, 'Not found')}</p>;

  const isAdmin = user?.role.code === 'admin';
  const own = a.createdBy.id === user?.id;
  const editable =
    ['draft', 'rejected'].includes(a.status) && (own || isAdmin) && can('stockAdjustments:create');
  const canDecide = a.status === 'submitted' && can('stockAdjustments:approve');
  const posted = a.status === 'approved';

  const run = async (action: 'submit' | 'approve' | 'reject', reason?: string, done?: string) => {
    try {
      await act({ id: a.id, action, reason }).unwrap();
      toast.success(done ?? 'Done');
      setRejecting(false);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <>
      <Link
        to={`/stock/${type}`}
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> {text.title}
      </Link>
      <PageHeader
        title={`${text.title} ${a.number}`}
        description={`${formatDate(a.date)}${a.reason ? ` · ${a.reason.name}` : ''}${a.note ? ` · ${a.note}` : ''}`}
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <section className="relative overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-100 text-sm">
            <thead className="bg-slate-50 text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Material</th>
                {type === 'count' ? (
                  <>
                    <th className="px-4 py-3 text-right">
                      {posted ? 'System at approval' : 'System when counted'}
                    </th>
                    <th className="px-4 py-3 text-right">Counted</th>
                  </>
                ) : (
                  <th className="px-4 py-3 text-right">Quantity</th>
                )}
                <th className="px-4 py-3 text-right">{posted ? 'Posted' : 'Difference'}</th>
                {posted && <th className="px-4 py-3 text-right">Value</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {a.lines.map((l) => {
                const u = l.material.baseUnit;
                const change = posted
                  ? l.postedQty!
                  : type === 'damage'
                    ? D(l.qty).negated().toFixed()
                    : D(l.qty)
                        .minus(l.systemQty ?? 0)
                        .toFixed();
                return (
                  <tr key={l.id}>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-slate-900">{l.material.name}</span>
                      <span className="ml-2 font-mono text-xs text-slate-400">
                        {l.material.code}
                      </span>
                      {l.note && <p className="text-xs text-slate-500">{l.note}</p>}
                    </td>
                    {type === 'count' ? (
                      <>
                        <td className="px-4 py-3 text-right text-slate-500">
                          {fmtQty(l.systemQty ?? '0', u)}
                        </td>
                        <td className="px-4 py-3 text-right">{fmtQty(l.qty, u)}</td>
                      </>
                    ) : (
                      <td className="px-4 py-3 text-right">{fmtQty(l.qty, u)}</td>
                    )}
                    <td
                      className={`px-4 py-3 text-right font-semibold ${D(change).lt(0) ? 'text-rose-600' : D(change).gt(0) ? 'text-emerald-600' : 'text-slate-400'}`}
                    >
                      {D(change).isZero() ? 'No change' : fmtSignedQty(change, u)}
                    </td>
                    {posted && (
                      <td className="px-4 py-3 text-right">{formatMoney(l.postedValue ?? '0')}</td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
        <WorkflowPanel
          record={a}
          actions={
            <>
              {editable && (
                <>
                  <Button
                    icon={<Send className="h-4 w-4" />}
                    loading={actState.isLoading}
                    onClick={() => void run('submit', undefined, 'Sent for approval')}
                  >
                    Send for approval
                  </Button>
                  <Button
                    variant="secondary"
                    icon={<Pencil className="h-4 w-4" />}
                    onClick={() => navigate(`/stock/${type}/${a.id}/edit`)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    icon={<Trash2 className="h-4 w-4" />}
                    onClick={() => {
                      if (!window.confirm(`Discard draft ${a.number}?`)) return;
                      remove(a.id)
                        .unwrap()
                        .then(() => navigate(`/stock/${type}`))
                        .catch((e) => toast.error(errorMessage(e)));
                    }}
                  >
                    Discard draft
                  </Button>
                </>
              )}
              {canDecide &&
                (own && !isAdmin ? (
                  <p className="text-xs text-slate-500">
                    You entered this, so another approver must decide.
                  </p>
                ) : (
                  <>
                    <Button
                      icon={<Check className="h-4 w-4" />}
                      loading={actState.isLoading}
                      onClick={() => void run('approve', undefined, 'Approved; stock updated')}
                    >
                      Approve and update stock
                    </Button>
                    <Button
                      variant="secondary"
                      icon={<X className="h-4 w-4" />}
                      onClick={() => setRejecting(true)}
                    >
                      Reject
                    </Button>
                  </>
                ))}
            </>
          }
        />
      </div>
      <ReasonModal
        open={rejecting}
        title={`Reject ${a.number}`}
        confirmLabel="Reject"
        danger
        loading={actState.isLoading}
        onClose={() => setRejecting(false)}
        onConfirm={(reason) => void run('reject', reason, 'Rejected')}
      />
    </>
  );
};
