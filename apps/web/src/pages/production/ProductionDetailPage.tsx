import { AlertTriangle, ArrowLeft, Check, Pencil, RotateCcw, Send, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { ShortageDto } from '@jb/contracts';
import { Button, PageHeader, StatCard, StatusBadge, formatDate, formatMoney } from '@jb/ui';
import { ReasonModal } from '@/components/ReasonModal';
import { WorkflowPanel } from '@/components/WorkflowPanel';
import { usePermissions } from '@/hooks/usePermissions';
import { errorCode, errorDetails, errorMessage } from '@/lib/apiError';
import { D, fmtQty, fmtRate } from '@/lib/num';
import {
  useDeleteProductionMutation,
  useGetProductionQuery,
  useProductionActionMutation,
} from '@/services/productionApi';

/** FR-PRD-04..10, FR-CST-01: a production with its ingredients, lots used, cost and approval. */
export const ProductionDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, can } = usePermissions();
  const { data: p, isLoading, error } = useGetProductionQuery(id!);
  const [act, actState] = useProductionActionMutation();
  const [remove] = useDeleteProductionMutation();
  const [asking, setAsking] = useState<'reject' | 'reverse' | null>(null);
  const [shortages, setShortages] = useState<ShortageDto[] | null>(null);

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>;
  if (!p)
    return <p className="text-sm text-danger">{errorMessage(error, 'Production not found')}</p>;

  const isAdmin = user?.role.code === 'admin';
  const own = p.createdBy.id === user?.id;
  const editable =
    ['draft', 'rejected'].includes(p.status) && (own || isAdmin) && can('production:create');
  const canDecide = p.status === 'submitted' && can('production:approve');
  const unit = p.foodItem.unit;

  const run = async (
    action: 'submit' | 'approve' | 'reject' | 'reverse',
    reason?: string,
    done = 'Done',
  ) => {
    setShortages(null);
    try {
      await act({ id: p.id, action, reason }).unwrap();
      toast.success(done);
      setAsking(null);
    } catch (e) {
      const list = errorDetails<{ shortages?: ShortageDto[] }>(e)?.shortages;
      if (errorCode(e) === 'INSUFFICIENT_STOCK' && list) {
        setShortages(list);
        toast.error('Not enough stock to approve');
      } else toast.error(errorMessage(e));
    }
  };

  const discard = async () => {
    if (!window.confirm(`Discard draft ${p.number}? This cannot be undone.`)) return;
    try {
      await remove(p.id).unwrap();
      toast.success('Draft discarded');
      navigate('/production');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <>
      <Link
        to="/production"
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> Production
      </Link>
      <PageHeader
        title={`${p.foodItem.name} · ${p.number}`}
        description={`${formatDate(p.date)} · ${p.kitchen.name} · ${p.section.name} · recipe v${p.recipe.versionNo} · ${fmtQty(p.batches)} batch${D(p.batches).eq(1) ? '' : 'es'}`}
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          {shortages && (
            <div
              className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
              role="alert"
            >
              <p className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-5 w-5" /> Approval blocked: not enough stock
              </p>
              <ul className="mt-2 space-y-1">
                {shortages.map((s) => (
                  <li key={`${s.ingredientType}:${s.id}`} className="flex justify-between gap-4">
                    <span>{s.name}</span>
                    <span>
                      need {fmtQty(s.needed, s.unit)} · have {fmtQty(s.available, s.unit)} · short{' '}
                      <strong>{fmtQty(D(s.needed).minus(s.available).toFixed(), s.unit)}</strong>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs">
                Buy or produce the missing stock, then approve again. Nothing was changed.
              </p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Planned output" value={fmtQty(p.plannedOutput, unit)} />
            <StatCard
              label="Actual output"
              value={p.actualOutput ? fmtQty(p.actualOutput, unit) : '—'}
            />
            <StatCard
              label="Yield"
              value={p.yieldPct ? `${p.yieldPct}%` : '—'}
              accent={p.yieldPct && D(p.yieldPct).lt(95) ? 'bg-amber-50 text-amber-600' : undefined}
            />
            <StatCard
              label="Cost per unit"
              value={p.costs ? fmtRate(p.costs.unitCost, unit) : '—'}
              subtitle={
                p.costs
                  ? p.costStatus === 'provisional'
                    ? 'Provisional until the oil batch closes'
                    : 'Final'
                  : 'After approval'
              }
            />
          </div>

          <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Ingredient</th>
                  <th className="px-4 py-3 text-right">Planned</th>
                  <th className="px-4 py-3 text-right">Actual</th>
                  <th className="px-4 py-3 text-right">Cost</th>
                  <th className="px-4 py-3">Price tags used</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {p.lines.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {l.ingredient.name}
                        {l.ingredientType === 'item' && (
                          <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                            Prepared item
                          </span>
                        )}
                      </p>
                      {l.varianceReason && (
                        <p className="text-xs text-amber-700">“{l.varianceReason}”</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap text-slate-500">
                      {fmtQty(l.plannedQty, l.ingredient.unit)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <span className="font-semibold text-slate-900">
                        {fmtQty(l.actualQty, l.ingredient.unit)}
                      </span>
                      {l.variancePct && !D(l.variancePct).isZero() && (
                        <span className="block text-xs text-amber-600">
                          {D(l.variancePct).gt(0) ? '+' : ''}
                          {l.variancePct}%
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {l.fromOilBatch ? (
                        <span className="text-xs text-amber-700">From oil batch</span>
                      ) : l.cost ? (
                        formatMoney(l.cost)
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {l.lots.length === 0 && (
                        <span className="text-slate-400">
                          {p.approvedAt ? '—' : 'After approval'}
                        </span>
                      )}
                      {l.lots.map((lot) => (
                        <span key={lot.lotNo} className="block whitespace-nowrap">
                          <span className="font-mono font-semibold">{lot.lotNo}</span>{' '}
                          <span className="text-slate-500">
                            {fmtQty(lot.qty, l.ingredient.unit)} ×{' '}
                            {fmtRate(lot.unitCost, l.ingredient.unit)}
                          </span>
                        </span>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
              <h2 className="mb-2 font-semibold text-slate-900">Extra costs</h2>
              {p.extraCosts.length === 0 && <p className="text-slate-400">None</p>}
              {p.extraCosts.map((x) => (
                <p key={x.id} className="flex justify-between text-slate-600">
                  <span>
                    {x.extraCostType.name}
                    <span className="ml-2 text-xs text-slate-400">
                      {x.method === 'percent_of_material'
                        ? `${x.value}% of materials`
                        : `${formatMoney(x.value)} × batches`}
                    </span>
                  </span>
                  <span>{x.amount ? formatMoney(x.amount) : '—'}</span>
                </p>
              ))}
              {p.note && <p className="mt-3 rounded-lg bg-slate-50 p-2 text-slate-600">{p.note}</p>}
            </div>
            <div className="space-y-1 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">Cost</h2>
                {p.costStatus && <StatusBadge status={p.costStatus} />}
              </div>
              {p.costs ? (
                <>
                  <p className="flex justify-between text-slate-600">
                    Materials <span>{formatMoney(p.costs.materialCost)}</span>
                  </p>
                  <p className="flex justify-between text-slate-600">
                    Prepared items <span>{formatMoney(p.costs.preparedItemCost)}</span>
                  </p>
                  <p className="flex justify-between text-slate-600">
                    Oil share{' '}
                    <span>
                      {p.costStatus === 'provisional'
                        ? 'when the batch closes'
                        : formatMoney(p.costs.oilCost)}
                    </span>
                  </p>
                  <p className="flex justify-between text-slate-600">
                    Extra costs <span>{formatMoney(p.costs.extraCost)}</span>
                  </p>
                  <p className="flex justify-between border-t border-slate-100 pt-2 text-base font-bold text-slate-900">
                    Total <span>{formatMoney(p.costs.totalCost)}</span>
                  </p>
                  <p className="flex justify-between font-semibold text-brand-dark">
                    Per {unit} <span>{fmtRate(p.costs.unitCost, unit)}</span>
                  </p>
                  {p.outputLot && (
                    <p className="pt-2 text-xs text-slate-500">
                      Finished lot{' '}
                      <span className="font-mono font-semibold">{p.outputLot.lotNo}</span> ·{' '}
                      {fmtQty(p.outputLot.qtyRemaining, unit)} of {fmtQty(p.outputLot.qtyIn, unit)}{' '}
                      left
                    </p>
                  )}
                </>
              ) : (
                <p className="text-slate-400">
                  Worked out from the oldest price tags (FIFO) when the Manager approves.
                </p>
              )}
            </div>
          </section>
        </div>

        <WorkflowPanel
          record={p}
          actions={
            <>
              {editable && (
                <>
                  <Button
                    size="lg"
                    icon={<Send className="h-4 w-4" />}
                    loading={actState.isLoading}
                    onClick={() => void run('submit', undefined, 'Sent for approval')}
                  >
                    Send for approval
                  </Button>
                  <Button
                    size="lg"
                    variant="secondary"
                    icon={<Pencil className="h-4 w-4" />}
                    onClick={() => navigate(`/production/${p.id}/edit`)}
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
                    You entered this production, so another approver must decide.
                  </p>
                ) : (
                  <>
                    <Button
                      icon={<Check className="h-4 w-4" />}
                      loading={actState.isLoading}
                      onClick={() =>
                        void run('approve', undefined, 'Approved; output added to finished stock')
                      }
                    >
                      Approve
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
              {p.status === 'approved' && can('production:delete') && (
                <Button
                  variant="secondary"
                  icon={<RotateCcw className="h-4 w-4" />}
                  onClick={() => setAsking('reverse')}
                >
                  Reverse production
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
        description="Puts the ingredients back into the price tags they came from and takes the output out of finished stock. Only possible while none of the output has been used."
        confirmLabel="Reverse"
        danger
        loading={actState.isLoading}
        onClose={() => setAsking(null)}
        onConfirm={(reason) => void run('reverse', reason, 'Production reversed')}
      />
    </>
  );
};
