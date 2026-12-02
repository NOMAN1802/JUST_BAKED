import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Droplets,
  Lock,
  Pencil,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { OilBatchDto } from '@jb/contracts';
import {
  Button,
  Modal,
  PageHeader,
  StatCard,
  StatusBadge,
  TextField,
  cn,
  formatDate,
  formatMoney,
} from '@jb/ui';
import { NumberStepper } from '@/components/NumberStepper';
import { ReasonModal } from '@/components/ReasonModal';
import { WorkflowPanel } from '@/components/WorkflowPanel';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage, fieldErrors } from '@/lib/apiError';
import { D, fmtQty, fmtRate } from '@/lib/num';
import {
  useCloseOilBatchMutation,
  useDeleteOilBatchMutation,
  useGetOilBatchQuery,
  useOilActionMutation,
} from '@/services/oilApi';

const KIND = { open: 'Opening issue', top_up: 'Top-up', carry_in: 'Carried in' } as const;
const ACTION = {
  carry_forward: 'Carry into a new batch',
  return_to_stock: 'Return to the store',
  discard: 'Throw away',
} as const;

/** FR-OIL-01..06: an oil batch, the oil issued into it, the productions sharing it and closing. */
export const OilBatchDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, can } = usePermissions();
  const { data: b, isLoading, error } = useGetOilBatchQuery(id!);
  const [act, actState] = useOilActionMutation();
  const [remove] = useDeleteOilBatchMutation();
  const [asking, setAsking] = useState<null | 'reject' | 'refuse' | 'topup' | 'close'>(null);

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>;
  if (!b)
    return <p className="text-sm text-danger">{errorMessage(error, 'Oil batch not found')}</p>;
  const unit = b.material.unit;
  const isAdmin = user?.role.code === 'admin';
  const own = b.createdBy.id === user?.id;
  const canApprove = can('oilBatches:approve');
  const editable =
    ['draft', 'rejected'].includes(b.status) && (own || isAdmin) && can('oilBatches:create');

  const run = async (path: string, body?: unknown, done?: string) => {
    try {
      const r = await act({ id: b.id, path, body }).unwrap();
      toast.success(done ?? r.message ?? 'Done');
      setAsking(null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <>
      <Link
        to="/oil-batches"
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> Oil batches
      </Link>
      <PageHeader
        title={`${b.material.name} · ${b.number}`}
        description={`Opened ${formatDate(b.date)} · ${b.kitchen.name}${b.carriedFrom ? ` · carried from ${b.carriedFrom.number}` : ''}`}
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          {b.stale && (
            <p className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <AlertTriangle className="h-5 w-5" /> This batch has been open longer than the
              reminder setting. Close it when the oil is finished.
            </p>
          )}
          {b.pendingProductions.length > 0 && b.status === 'open' && (
            <p className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-800">
              Waiting productions:{' '}
              {b.pendingProductions.map((p, i) => (
                <span key={p.id}>
                  {i > 0 && ', '}
                  <Link className="font-semibold underline" to={`/production/${p.id}`}>
                    {p.number}
                  </Link>{' '}
                  ({p.status})
                </span>
              ))}
              . Approve or reject them before closing.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Oil issued"
              value={fmtQty(b.issuedQty, unit)}
              icon={<Droplets className="h-5 w-5" />}
            />
            <StatCard label="Cost issued" value={formatMoney(b.issuedCost)} />
            <StatCard
              label="Cost per unit"
              value={b.avgUnitCost ? fmtRate(b.avgUnitCost, unit) : '—'}
            />
            <StatCard
              label="Shared out"
              value={b.netCost ? formatMoney(b.netCost) : '—'}
              subtitle={b.netCost ? 'Net batch cost' : 'When the batch closes'}
            />
          </div>

          <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <h2 className="px-4 pt-4 font-semibold text-slate-900">Oil going in</h2>
            <table className="mt-2 min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2">What</th>
                  <th className="px-4 py-2">Date</th>
                  <th className="px-4 py-2 text-right">Quantity</th>
                  <th className="px-4 py-2 text-right">Cost</th>
                  <th className="px-4 py-2">Status</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {b.issues.map((i) => (
                  <tr key={i.id}>
                    <td className="px-4 py-2.5">
                      {KIND[i.kind]}
                      <span className="block text-xs text-slate-400">
                        {i.createdBy.name}
                        {i.note ? ` · ${i.note}` : ''}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">{formatDate(i.date)}</td>
                    <td className="px-4 py-2.5 text-right">{fmtQty(i.qty, unit)}</td>
                    <td className="px-4 py-2.5 text-right">{i.cost ? formatMoney(i.cost) : '—'}</td>
                    <td className="px-4 py-2.5">
                      <StatusBadge
                        status={
                          i.status === 'posted'
                            ? 'approved'
                            : i.status === 'pending'
                              ? 'submitted'
                              : 'rejected'
                        }
                      />
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      {i.kind === 'top_up' &&
                        i.status === 'pending' &&
                        canApprove &&
                        i.createdBy.id !== user?.id && (
                          <span className="inline-flex gap-2">
                            <Button
                              size="sm"
                              loading={actState.isLoading}
                              onClick={() => void run(`top-ups/${i.id}/approve`)}
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => void run(`top-ups/${i.id}/reject`)}
                            >
                              Reject
                            </Button>
                          </span>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <h2 className="px-4 pt-4 font-semibold text-slate-900">Productions sharing this oil</h2>
            <table className="mt-2 min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2">Production</th>
                  <th className="px-4 py-2 text-right">Output</th>
                  <th className="px-4 py-2 text-right">Weight</th>
                  <th className="px-4 py-2 text-right">Share</th>
                  <th className="px-4 py-2 text-right">Oil cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {b.links.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                      No approved production has used this batch yet
                    </td>
                  </tr>
                )}
                {b.links.map((l) => (
                  <tr key={l.production.id}>
                    <td className="px-4 py-2.5">
                      <Link
                        to={`/production/${l.production.id}`}
                        className="font-semibold text-brand hover:underline"
                      >
                        {l.production.number}
                      </Link>{' '}
                      {l.production.foodItem.name}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {fmtQty(l.production.actualOutput, l.production.foodItem.unit)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {l.production.outputKg ? (
                        fmtQty(l.production.outputKg, 'kg')
                      ) : (
                        <span className="text-amber-600">no weight</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {l.sharePct ? `${D(l.sharePct).toFixed()}%` : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold">
                      {l.allocatedCost ? formatMoney(l.allocatedCost) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {b.close && (
            <section className="space-y-1 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
              <h2 className="mb-2 font-semibold text-slate-900">
                {b.status === 'closing' ? 'Closing (waiting for approval)' : 'Closed'}
              </h2>
              <p className="flex justify-between text-slate-600">
                Oil left{' '}
                <span>
                  {fmtQty(b.close.remainingQty, unit)} · {ACTION[b.close.remainingAction]}
                </span>
              </p>
              {b.close.discardReason && (
                <p className="text-slate-600">Reason: “{b.close.discardReason}”</p>
              )}
              {b.close.remainingValue && (
                <p className="flex justify-between text-slate-600">
                  Value taken out <span>{formatMoney(b.close.remainingValue)}</span>
                </p>
              )}
              {b.carriedTo && (
                <p className="text-slate-600">
                  Carried into{' '}
                  <Link
                    to={`/oil-batches/${b.carriedTo.id}`}
                    className="font-semibold text-brand hover:underline"
                  >
                    {b.carriedTo.number}
                  </Link>
                </p>
              )}
              {b.close.closedBy && (
                <p className="text-xs text-slate-400">Closed by {b.close.closedBy.name}</p>
              )}
            </section>
          )}
        </div>

        <WorkflowPanel
          record={b}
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
                    onClick={() => navigate(`/oil-batches/${b.id}/edit`)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    icon={<Trash2 className="h-4 w-4" />}
                    onClick={async () => {
                      if (!window.confirm(`Discard draft ${b.number}?`)) return;
                      try {
                        await remove(b.id).unwrap();
                        navigate('/oil-batches');
                      } catch (e) {
                        toast.error(errorMessage(e));
                      }
                    }}
                  >
                    Discard draft
                  </Button>
                </>
              )}
              {b.status === 'submitted' &&
                canApprove &&
                (own && !isAdmin ? (
                  <p className="text-xs text-slate-500">
                    You opened this batch, so another approver must decide.
                  </p>
                ) : (
                  <>
                    <Button
                      icon={<Check className="h-4 w-4" />}
                      loading={actState.isLoading}
                      onClick={() => void run('approve')}
                    >
                      Approve and issue oil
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
              {b.status === 'open' && can('oilBatches:edit') && (
                <>
                  <Button
                    size="lg"
                    variant="secondary"
                    icon={<Plus className="h-4 w-4" />}
                    onClick={() => setAsking('topup')}
                  >
                    Top up
                  </Button>
                  <Button
                    size="lg"
                    icon={<Lock className="h-4 w-4" />}
                    onClick={() => setAsking('close')}
                  >
                    Close batch
                  </Button>
                </>
              )}
              {b.status === 'closing' && canApprove && (
                <>
                  <Button
                    icon={<Check className="h-4 w-4" />}
                    loading={actState.isLoading}
                    onClick={() => void run('close/approve')}
                  >
                    Approve discard and close
                  </Button>
                  <Button
                    variant="secondary"
                    icon={<X className="h-4 w-4" />}
                    onClick={() => setAsking('refuse')}
                  >
                    Refuse discard
                  </Button>
                </>
              )}
            </>
          }
        />
      </div>

      <ReasonModal
        open={asking === 'reject'}
        title={`Reject ${b.number}`}
        description="It goes back to the person who opened it, with your reason."
        confirmLabel="Reject"
        danger
        loading={actState.isLoading}
        onClose={() => setAsking(null)}
        onConfirm={(reason) => void run('reject', { reason })}
      />
      <ReasonModal
        open={asking === 'refuse'}
        title="Refuse the discard"
        description="The batch stays open; staff can close it again another way."
        confirmLabel="Refuse"
        danger
        loading={actState.isLoading}
        onClose={() => setAsking(null)}
        onConfirm={(reason) => void run('close/reject', { reason })}
      />
      {asking === 'topup' && <TopUpModal batch={b} onClose={() => setAsking(null)} />}
      {asking === 'close' && <CloseModal batch={b} onClose={() => setAsking(null)} />}
    </>
  );
};

/** FR-OIL-03 */
const TopUpModal = ({ batch, onClose }: { batch: OilBatchDto; onClose: () => void }) => {
  const [qty, setQty] = useState('1');
  const [note, setNote] = useState('');
  const [act, state] = useOilActionMutation();
  return (
    <Modal
      open
      onClose={onClose}
      title={`Top up ${batch.number}`}
      description="The extra oil is issued from the store when the Manager approves."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={state.isLoading}
            onClick={async () => {
              try {
                await act({ id: batch.id, path: 'top-ups', body: { qty, note } }).unwrap();
                toast.success('Top-up sent for approval');
                onClose();
              } catch (e) {
                toast.error(errorMessage(e));
              }
            }}
          >
            Send for approval
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <NumberStepper
          label="Quantity"
          value={qty}
          onChange={setQty}
          unit={batch.material.unit}
          step="0.5"
        />
        <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Modal>
  );
};

/** FR-OIL-04..06: what is left, what happens to it, and how the cost is split. */
const CloseModal = ({ batch, onClose }: { batch: OilBatchDto; onClose: () => void }) => {
  const [remaining, setRemaining] = useState('0');
  const [action, setAction] = useState<keyof typeof ACTION>('carry_forward');
  const [reason, setReason] = useState('');
  const [method, setMethod] = useState(batch.splitMethod);
  const [shares, setShares] = useState<Record<string, string>>(
    Object.fromEntries(batch.links.map((l) => [l.production.id, l.sharePct ?? ''])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [close, state] = useCloseOilBatchMutation();
  const unit = batch.material.unit;
  const avg = D(batch.avgUnitCost ?? 0);
  const leaving = action !== 'discard' ? D(remaining).times(avg) : D(0);
  const net = D(batch.issuedCost).minus(leaving);
  const total = Object.values(shares).reduce((a, v) => a.plus(D(v)), D(0));
  const needsApproval = action === 'discard' && D(remaining).gt(0);

  const submit = async () => {
    setErrors({});
    try {
      const r = await close({
        id: batch.id,
        body: {
          remainingQty: remaining,
          remainingAction: action,
          discardReason: reason,
          splitMethod: method,
          shares:
            method === 'staff_estimate'
              ? Object.entries(shares).map(([productionId, sharePct]) => ({
                  productionId,
                  sharePct: sharePct || '0',
                }))
              : [],
        },
      }).unwrap();
      toast.success(r.message ?? 'Closed');
      onClose();
    } catch (e) {
      const f = fieldErrors(e);
      setErrors(f);
      toast.error(Object.keys(f).length ? 'Please check the highlighted fields' : errorMessage(e));
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={`Close ${batch.number}`}
      description={`${fmtQty(batch.issuedQty, unit)} issued for ${formatMoney(batch.issuedCost)}.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={state.isLoading} onClick={() => void submit()}>
            {needsApproval ? 'Send discard for approval' : 'Close and share the cost'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <NumberStepper
          label="Oil left in the pan"
          value={remaining}
          onChange={setRemaining}
          unit={unit}
          step="0.5"
          error={errors.remainingQty}
        />
        <div className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(ACTION) as (keyof typeof ACTION)[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setAction(k)}
              className={cn(
                'min-h-12 rounded-xl border px-3 text-sm font-semibold',
                action === k
                  ? 'border-brand bg-brand-light/50 text-brand-dark'
                  : 'border-slate-200 text-slate-600',
              )}
            >
              {ACTION[k]}
            </button>
          ))}
        </div>
        {action === 'discard' && D(remaining).gt(0) && (
          <TextField
            label="Why is it thrown away?"
            required
            value={reason}
            error={errors.discardReason}
            hint="Throwing oil away needs the Manager's approval (zero-waste policy)."
            onChange={(e) => setReason(e.target.value)}
          />
        )}
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-700">Share the cost</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ['output_weight', 'By amount of food made'],
                ['staff_estimate', 'By staff estimate (%)'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMethod(k)}
                className={cn(
                  'min-h-12 rounded-xl border px-3 text-sm font-semibold',
                  method === k
                    ? 'border-brand bg-brand-light/50 text-brand-dark'
                    : 'border-slate-200 text-slate-600',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {method === 'staff_estimate' && batch.links.length > 0 && (
          <div className="space-y-2">
            {batch.links.map((l) => (
              <div
                key={l.production.id}
                className="grid grid-cols-[1fr_7rem] items-center gap-2 text-sm"
              >
                <span>
                  {l.production.number} · {l.production.foodItem.name}
                </span>
                <div className="flex h-12 items-center rounded-xl border border-slate-300 px-3">
                  <input
                    inputMode="decimal"
                    aria-label={`Share for ${l.production.number}`}
                    className="w-full min-w-0 bg-transparent text-right font-semibold outline-none"
                    value={shares[l.production.id] ?? ''}
                    onChange={(e) =>
                      setShares((s) => ({ ...s, [l.production.id]: e.target.value }))
                    }
                  />
                  <span className="ml-1 text-slate-400">%</span>
                </div>
              </div>
            ))}
            <p
              className={cn(
                'text-right text-sm font-semibold',
                total.eq(100) ? 'text-success' : 'text-danger',
              )}
            >
              Total {total.toFixed()}%
            </p>
          </div>
        )}
        <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
          Cost to share: <strong>{formatMoney(net.toFixed(2))}</strong>
          {action !== 'discard' &&
            D(remaining).gt(0) &&
            ` (${fmtQty(remaining, unit)} leaves the batch at ${fmtRate(avg.toFixed(), unit)})`}
          {batch.links.length === 0 &&
            ' · no approved production is linked, so nothing is shared out'}
        </p>
      </div>
    </Modal>
  );
};
