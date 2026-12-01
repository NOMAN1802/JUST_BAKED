import { Lock, LockOpen, Search } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { OpeningStockRow } from '@jb/contracts';
import { Button, PageHeader, formatDate, formatDateTime, formatMoney, inputClass } from '@jb/ui';
import { ReasonModal } from '@/components/ReasonModal';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage } from '@/lib/apiError';
import { D, fmtQty, fmtRate } from '@/lib/num';
import {
  useOpeningLockMutation,
  useOpeningStockQuery,
  useSetOpeningStockMutation,
} from '@/services/stockApi';

/** One material's opening stock row: entered once by the store keeper; the Admin can correct it. */
const Row = ({
  row,
  locked,
  isAdmin,
  canEnter,
}: {
  row: OpeningStockRow;
  locked: boolean;
  isAdmin: boolean;
  canEnter: boolean;
}) => {
  const [qty, setQty] = useState(row.entry?.qty ?? '');
  const [cost, setCost] = useState(
    row.entry?.unitCost ?? (D(row.material.standardPrice).gt(0) ? row.material.standardPrice : ''),
  );
  const [askReason, setAskReason] = useState(false);
  const [save, { isLoading }] = useSetOpeningStockMutation();
  const editable = isAdmin ? !row.entry?.lotTouched : canEnter && !locked && !row.entry;
  const changed = qty !== (row.entry?.qty ?? '') || cost !== (row.entry?.unitCost ?? cost);
  const u = row.material.baseUnit;

  const submit = async (reason?: string) => {
    try {
      await save({ materialId: row.material.id, body: { qty, unitCost: cost, reason } }).unwrap();
      toast.success(`${row.material.name}: opening stock saved`);
      setAskReason(false);
    } catch (e) {
      const fields = (e as { data?: { errors?: { message: string }[] } }).data?.errors;
      toast.error(fields?.length ? fields.map((f) => f.message).join('. ') : errorMessage(e));
    }
  };

  return (
    <tr className={row.entry ? '' : 'bg-amber-50/30'}>
      <td className="px-4 py-2">
        <span className="font-semibold text-slate-900">{row.material.name}</span>
        <span className="ml-2 font-mono text-xs text-slate-400">{row.material.code}</span>
        {row.entry && (
          <p className="text-xs text-slate-400">
            {row.entry.enteredBy.name} · {formatDate(row.entry.date)}
            {row.entry.lotTouched && ' · already used, cannot change'}
          </p>
        )}
      </td>
      <td className="w-36 px-4 py-2">
        {editable ? (
          <div className="relative">
            <input
              inputMode="decimal"
              className={`${inputClass()} h-9 pr-10`}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              aria-label={`Quantity of ${row.material.name}`}
            />
            <span className="absolute top-2 right-3 text-xs text-slate-400">{u}</span>
          </div>
        ) : (
          <span className="text-slate-700">{row.entry ? fmtQty(row.entry.qty, u) : '—'}</span>
        )}
      </td>
      <td className="w-40 px-4 py-2">
        {editable ? (
          <div className="relative">
            <input
              inputMode="decimal"
              className={`${inputClass()} h-9 pr-12`}
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              aria-label={`Cost of ${row.material.name}`}
            />
            <span className="absolute top-2 right-3 text-xs text-slate-400">৳/{u}</span>
          </div>
        ) : (
          <span className="text-slate-700">{row.entry ? fmtRate(row.entry.unitCost, u) : '—'}</span>
        )}
      </td>
      <td className="px-4 py-2 text-right text-slate-600">
        {qty && cost ? formatMoney(D(qty).times(D(cost)).toFixed(2)) : '—'}
      </td>
      <td className="w-28 px-4 py-2 text-right">
        {editable && (
          <Button
            size="sm"
            disabled={!qty || !cost || (!!row.entry && !changed)}
            loading={isLoading}
            onClick={() => (locked ? setAskReason(true) : void submit())}
          >
            {row.entry ? 'Correct' : 'Save'}
          </Button>
        )}
        <ReasonModal
          open={askReason}
          title={`Change opening stock of ${row.material.name}`}
          description="Opening stock is locked. Your reason is kept in the audit log."
          confirmLabel="Save change"
          loading={isLoading}
          onClose={() => setAskReason(false)}
          onConfirm={(reason) => void submit(reason)}
        />
      </td>
    </tr>
  );
};

/** FR-STK-01: stock already in the store on day one, entered once with its cost. */
export const OpeningStockPage = () => {
  const { user, can } = usePermissions();
  const isAdmin = user?.role.code === 'admin';
  const { data, isLoading } = useOpeningStockQuery();
  const [lock, lockState] = useOpeningLockMutation();
  const [unlocking, setUnlocking] = useState(false);
  const [filter, setFilter] = useState('');

  const rows = (data?.rows ?? []).filter((r) =>
    `${r.material.code} ${r.material.name}`.toLowerCase().includes(filter.toLowerCase()),
  );
  const entered = data?.rows.filter((r) => r.entry).length ?? 0;
  const total = (data?.rows ?? []).reduce(
    (a, r) => (r.entry ? a.plus(D(r.entry.qty).times(r.entry.unitCost)) : a),
    D(0),
  );

  return (
    <>
      <PageHeader
        title="Opening stock"
        description="What is already in the store on the first day, with its cost. Each entry becomes the first price tag. Entered once; after locking only the Admin can change it."
        actions={
          isAdmin &&
          data &&
          (data.locked ? (
            <Button
              variant="secondary"
              icon={<LockOpen className="h-4 w-4" />}
              onClick={() => setUnlocking(true)}
            >
              Unlock
            </Button>
          ) : (
            <Button
              icon={<Lock className="h-4 w-4" />}
              loading={lockState.isLoading}
              onClick={() => {
                if (
                  window.confirm('Lock opening stock? After this only the Admin can change it.')
                ) {
                  lock({ lock: true })
                    .unwrap()
                    .then(() => toast.success('Opening stock locked'))
                    .catch((e) => toast.error(errorMessage(e)));
                }
              }}
            >
              Lock opening stock
            </Button>
          ))
        }
      />
      {data && (
        <div
          className={`flex flex-wrap items-center gap-x-6 gap-y-1 rounded-2xl border p-4 text-sm ${data.locked ? 'border-violet-200 bg-violet-50 text-violet-800' : 'border-slate-200 bg-white text-slate-600'}`}
        >
          <span className="font-semibold">{data.locked ? 'Locked' : 'Open for entry'}</span>
          {data.locked && data.lockedBy && (
            <span>
              by {data.lockedBy.name} on {formatDateTime(data.lockedAt!)}
            </span>
          )}
          <span>
            {entered} of {data.rows.length} materials entered
          </span>
          <span>Total value {formatMoney(total.toFixed(2))}</span>
        </div>
      )}
      <div className="relative max-w-sm">
        <Search className="absolute top-3 left-3 h-4 w-4 text-slate-400" />
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Find a material"
          className={`${inputClass()} pl-9`}
          aria-label="Find a material"
        />
      </div>
      <div className="relative overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-100 text-sm">
          <thead className="bg-slate-50 text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3">Material</th>
              <th className="px-4 py-3">Quantity</th>
              <th className="px-4 py-3">Cost per unit</th>
              <th className="px-4 py-3 text-right">Value</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                  Loading…
                </td>
              </tr>
            )}
            {data &&
              rows.map((r) => (
                <Row
                  key={`${r.material.id}-${r.entry?.qty}-${r.entry?.unitCost}`}
                  row={r}
                  locked={data.locked}
                  isAdmin={isAdmin}
                  canEnter={can('openingStock:create')}
                />
              ))}
          </tbody>
        </table>
      </div>
      <ReasonModal
        open={unlocking}
        title="Unlock opening stock"
        description="Store keepers will be able to enter missing opening stock again."
        confirmLabel="Unlock"
        loading={lockState.isLoading}
        onClose={() => setUnlocking(false)}
        onConfirm={(reason) =>
          void lock({ lock: false, reason })
            .unwrap()
            .then(() => {
              toast.success('Opening stock unlocked');
              setUnlocking(false);
            })
            .catch((e) => toast.error(errorMessage(e)))
        }
      />
    </>
  );
};
