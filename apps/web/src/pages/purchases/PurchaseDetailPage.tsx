import { AlertTriangle, ArrowLeft, Check, Pencil, RotateCcw, Send, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button, PageHeader, formatDate, formatMoney } from '@jb/ui';
import { ReasonModal } from '@/components/ReasonModal';
import { WorkflowPanel } from '@/components/WorkflowPanel';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage } from '@/lib/apiError';
import { D, fmtQty, fmtRate } from '@/lib/num';
import {
  useDeletePurchaseMutation,
  useGetPurchaseQuery,
  usePurchaseActionMutation,
} from '@/services/purchasesApi';
import { PurchaseAttachmentCard } from './PurchaseAttachmentCard';

/** A purchase with its price tags, landed costs and approval actions. */
export const PurchaseDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, can } = usePermissions();
  const { data: p, isLoading, error } = useGetPurchaseQuery(id!);
  const [act, actState] = usePurchaseActionMutation();
  const [remove] = useDeletePurchaseMutation();
  const [asking, setAsking] = useState<'reject' | 'reverse' | null>(null);

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>;
  if (!p) return <p className="text-sm text-danger">{errorMessage(error, 'Purchase not found')}</p>;

  const isAdmin = user?.role.code === 'admin';
  const own = p.createdBy.id === user?.id;
  const editable =
    ['draft', 'rejected'].includes(p.status) && (own || isAdmin) && can('purchases:create');
  const canDecide = p.status === 'submitted' && can('purchases:approve');
  const flagged = p.lines.filter((l) => l.priceFlag);

  const run = async (
    action: 'submit' | 'approve' | 'reject' | 'reverse',
    reason?: string,
    done?: string,
  ) => {
    try {
      await act({ id: p.id, action, reason }).unwrap();
      toast.success(done ?? 'Done');
      setAsking(null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const discard = async () => {
    if (!window.confirm(`Discard draft ${p.number}? This cannot be undone.`)) return;
    try {
      await remove(p.id).unwrap();
      toast.success('Draft discarded');
      navigate('/purchases');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <>
      <Link
        to="/purchases"
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> Purchases
      </Link>
      <PageHeader
        title={`Purchase ${p.number}`}
        description={`${p.supplier.name} · ${formatDate(p.date)}${p.invoiceNo ? ` · Invoice ${p.invoiceNo}` : ''}`}
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          {flagged.length > 0 && p.status !== 'approved' && (
            <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <p>
                {flagged.length === 1 ? 'One price differs' : `${flagged.length} prices differ`}{' '}
                from the last price by more than the set limit. Check before approving.
              </p>
            </div>
          )}

          <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Material</th>
                  <th className="px-4 py-3 text-right">Quantity</th>
                  <th className="px-4 py-3 text-right">Price</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Charges</th>
                  <th className="px-4 py-3 text-right">Cost per unit</th>
                  <th className="px-4 py-3">Price tag</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {p.lines.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{l.material.name}</p>
                      <p className="font-mono text-xs text-slate-400">{l.material.code}</p>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {fmtQty(l.qty, l.unit.symbol)}
                      {l.unit.symbol !== l.material.baseUnit && (
                        <p className="text-xs text-slate-400">
                          = {fmtQty(l.baseQty, l.material.baseUnit)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {fmtRate(l.unitPrice, l.unit.symbol)}
                      {l.priceFlag && (
                        <p
                          className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600"
                          title="Differs from the last price"
                        >
                          <AlertTriangle className="h-3 w-3" /> last{' '}
                          {fmtRate(l.lastBasePrice ?? '0', l.material.baseUnit)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">{formatMoney(l.lineValue)}</td>
                    <td className="px-4 py-3 text-right text-slate-500">
                      {D(l.chargeShare).isZero() ? '—' : formatMoney(l.chargeShare)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold whitespace-nowrap text-slate-900">
                      {fmtRate(l.landedUnitCost, l.material.baseUnit)}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      {l.lot ? (
                        <span>
                          <span className="font-mono font-semibold">{l.lot.lotNo}</span>
                          <span className="block text-slate-400">
                            {fmtQty(l.lot.qtyRemaining, l.material.baseUnit)} left
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-400">After approval</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
              <h2 className="mb-2 font-semibold text-slate-900">Extra charges</h2>
              {p.charges.length === 0 && <p className="text-slate-400">None</p>}
              {p.charges.map((c) => (
                <p key={c.id} className="flex justify-between text-slate-600">
                  <span className="capitalize">
                    {c.kind}
                    {c.label ? ` · ${c.label}` : ''}
                  </span>
                  <span>{formatMoney(c.amount)}</span>
                </p>
              ))}
              {p.note && <p className="mt-3 rounded-lg bg-slate-50 p-2 text-slate-600">{p.note}</p>}
            </div>
            <div className="space-y-1 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
              <p className="flex justify-between text-slate-600">
                Items <span>{formatMoney(p.subtotal)}</span>
              </p>
              <p className="flex justify-between text-slate-600">
                Extra charges <span>{formatMoney(p.chargesTotal)}</span>
              </p>
              <p className="flex justify-between border-t border-slate-100 pt-2 text-base font-bold text-slate-900">
                Total <span>{formatMoney(p.total)}</span>
              </p>
            </div>
          </section>

          <PurchaseAttachmentCard
            purchase={p}
            canChange={
              ['draft', 'rejected'].includes(p.status) &&
              (own || isAdmin) &&
              can('purchases:edit')
            }
          />
        </div>

        <WorkflowPanel
          record={p}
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
                    onClick={() => navigate(`/purchases/${p.id}/edit`)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    icon={<Trash2 className="h-4 w-4" />}
                    onClick={() => void discard()}
                  >
                    Discard draft
                  </Button>
                </>
              )}
              {canDecide &&
                (own && !isAdmin ? (
                  <p className="text-xs text-slate-500">
                    You entered this purchase, so another approver must decide.
                  </p>
                ) : (
                  <>
                    <Button
                      icon={<Check className="h-4 w-4" />}
                      loading={actState.isLoading}
                      onClick={() => void run('approve', undefined, 'Approved; stock added')}
                    >
                      Approve and add to stock
                    </Button>
                    <Button
                      variant="secondary"
                      icon={<X className="h-4 w-4" />}
                      onClick={() => setAsking('reject')}
                    >
                      Reject
                    </Button>
                  </>
                ))}
              {p.status === 'approved' && can('purchases:delete') && (
                <Button
                  variant="secondary"
                  icon={<RotateCcw className="h-4 w-4" />}
                  onClick={() => setAsking('reverse')}
                >
                  Reverse purchase
                </Button>
              )}
            </>
          }
        />
      </div>

      <ReasonModal
        open={asking === 'reject'}
        title={`Reject ${p.number}`}
        description="It goes back to the person who entered it, with your reason."
        confirmLabel="Reject"
        danger
        loading={actState.isLoading}
        onClose={() => setAsking(null)}
        onConfirm={(reason) => void run('reject', reason, 'Rejected')}
      />
      <ReasonModal
        open={asking === 'reverse'}
        title={`Reverse ${p.number}`}
        description="Takes this purchase's stock back out. Only possible while none of it has been used."
        confirmLabel="Reverse"
        danger
        loading={actState.isLoading}
        onClose={() => setAsking(null)}
        onConfirm={(reason) => void run('reverse', reason, 'Purchase reversed')}
      />
    </>
  );
};
