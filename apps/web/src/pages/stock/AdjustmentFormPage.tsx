import { ArrowLeft, Plus, Send, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { AdjustmentDto, AdjustmentReasonDto, AdjustmentType } from '@jb/contracts';
import { Button, PageHeader, SelectField, TextField, inputClass } from '@jb/ui';
import { errorMessage } from '@/lib/apiError';
import { D, fmtQty, fmtSignedQty } from '@/lib/num';
import { useListMasterQuery } from '@/services/masterApi';
import {
  useAdjustmentActionMutation,
  useGetAdjustmentQuery,
  useLiveStockQuery,
  useSaveAdjustmentMutation,
} from '@/services/stockApi';
import { ADJUSTMENT_TEXT } from './adjustmentText';

const todayDhaka = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());

interface Line {
  materialId: string;
  qty: string;
  note: string;
}

/**
 * FR-STK-04: damage lists the materials lost. FR-STK-05: a count sheet lists every material with
 * its system stock; staff fill in only what they counted.
 */
export const AdjustmentFormPage = ({ type }: { type: AdjustmentType }) => {
  const { id } = useParams();
  const { data: existing, isLoading } = useGetAdjustmentQuery(id!, { skip: !id });
  if (id && (isLoading || !existing)) return <p className="text-sm text-slate-400">Loading…</p>;
  return (
    <AdjustmentForm key={existing?.updatedAt ?? 'new'} type={type} id={id} existing={existing} />
  );
};

const AdjustmentForm = ({
  type,
  id,
  existing,
}: {
  type: AdjustmentType;
  id?: string;
  existing?: AdjustmentDto;
}) => {
  const navigate = useNavigate();
  const text = ADJUSTMENT_TEXT[type];
  const { data: stock } = useLiveStockQuery({ page: 1, limit: 200 });
  const { data: reasonsRes } = useListMasterQuery({
    resource: 'adjustment-reasons',
    params: { all: 'true', active: 'true' },
  });
  const reasons = ((reasonsRes?.data ?? []) as unknown as AdjustmentReasonDto[]).filter(
    (r) => r.appliesTo === 'both' || r.appliesTo === type,
  );
  const [save, saveState] = useSaveAdjustmentMutation();
  const [act, actState] = useAdjustmentActionMutation();

  const [date, setDate] = useState(existing?.date ?? todayDhaka());
  const [reasonId, setReasonId] = useState(existing?.reason?.id ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [lines, setLines] = useState<Line[]>(
    existing?.lines.map((l) => ({ materialId: l.material.id, qty: l.qty, note: l.note ?? '' })) ?? [
      { materialId: '', qty: '', note: '' },
    ],
  );
  const [counts, setCounts] = useState<Record<string, string>>(
    Object.fromEntries((existing?.lines ?? []).map((l) => [l.material.id, l.qty])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const materials = useMemo(() => stock?.data ?? [], [stock]);
  const byId = (mid: string) => materials.find((m) => m.material.id === mid);

  const body = () => ({
    type,
    date,
    reasonId: reasonId || null,
    note,
    lines:
      type === 'count'
        ? Object.entries(counts)
            .filter(([, v]) => v.trim() !== '')
            .map(([materialId, qty]) => ({ materialId, qty: qty.trim(), note: '' }))
        : lines.filter((l) => l.materialId || l.qty),
  });

  const submit = async (andSend: boolean) => {
    setErrors({});
    try {
      const saved = await save({ id, body: body() }).unwrap();
      if (andSend) await act({ id: saved.id, action: 'submit' }).unwrap();
      toast.success(
        andSend ? `${saved.number} sent for approval` : `${saved.number} saved as draft`,
      );
      navigate(`/stock/${type}/${saved.id}`);
    } catch (e) {
      const fields = (e as { data?: { errors?: { path: string; message: string }[] } }).data
        ?.errors;
      if (fields?.length) setErrors(Object.fromEntries(fields.map((f) => [f.path, f.message])));
      else toast.error(errorMessage(e));
    }
  };

  const used = new Set(lines.map((l) => l.materialId));

  return (
    <div className="space-y-6">
      <Link
        to={id ? `/stock/${type}/${id}` : `/stock/${type}`}
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> {text.title}
      </Link>
      <PageHeader
        title={id ? `Edit ${existing?.number ?? ''}` : `New ${text.singular}`}
        description={text.description}
        actions={
          <>
            <Button
              variant="secondary"
              loading={saveState.isLoading && !actState.isLoading}
              onClick={() => void submit(false)}
            >
              Save draft
            </Button>
            <Button
              icon={<Send className="h-4 w-4" />}
              loading={actState.isLoading}
              onClick={() => void submit(true)}
            >
              Save and send for approval
            </Button>
          </>
        }
      />

      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3">
        <TextField
          label="Date"
          type="date"
          required
          max={todayDhaka()}
          value={date}
          error={errors.date}
          onChange={(e) => setDate(e.target.value)}
        />
        <SelectField
          label="Reason"
          required={type === 'damage'}
          placeholder={type === 'damage' ? 'Pick a reason' : 'Optional'}
          options={reasons.map((r) => ({ value: r.id, label: r.name }))}
          value={reasonId}
          error={errors.reasonId}
          onChange={(e) => setReasonId(e.target.value)}
        />
        <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
      </section>
      {errors.lines && <p className="text-sm text-danger">{errors.lines}</p>}

      {type === 'damage' ? (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Damaged or spoiled</h2>
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => setLines([...lines, { materialId: '', qty: '', note: '' }])}
            >
              Add material
            </Button>
          </div>
          {lines.map((l, i) => {
            const m = byId(l.materialId);
            const over = m && l.qty && D(l.qty).gt(m.qty);
            return (
              <div key={i} className="grid items-start gap-2 sm:grid-cols-[1fr_10rem_1fr_2.5rem]">
                <div>
                  <select
                    className={inputClass(!!errors[`lines.${i}.materialId`])}
                    value={l.materialId}
                    aria-label={`Material ${i + 1}`}
                    onChange={(e) =>
                      setLines(
                        lines.map((x, j) => (j === i ? { ...x, materialId: e.target.value } : x)),
                      )
                    }
                  >
                    <option value="">Pick a material</option>
                    {materials
                      .filter((x) => x.material.id === l.materialId || !used.has(x.material.id))
                      .map((x) => (
                        <option key={x.material.id} value={x.material.id}>
                          {x.material.code} · {x.material.name} (
                          {fmtQty(x.qty, x.material.baseUnit)} in stock)
                        </option>
                      ))}
                  </select>
                  {errors[`lines.${i}.materialId`] && (
                    <p className="mt-1 text-xs text-danger">{errors[`lines.${i}.materialId`]}</p>
                  )}
                </div>
                <div>
                  <div className="relative">
                    <input
                      inputMode="decimal"
                      className={`${inputClass(!!errors[`lines.${i}.qty`] || !!over)} pr-12`}
                      value={l.qty}
                      aria-label={`Quantity ${i + 1}`}
                      onChange={(e) =>
                        setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))
                      }
                    />
                    <span className="absolute top-2.5 right-3 text-xs text-slate-400">
                      {m?.material.baseUnit}
                    </span>
                  </div>
                  {(errors[`lines.${i}.qty`] || over) && (
                    <p className="mt-1 text-xs text-danger">
                      {errors[`lines.${i}.qty`] ?? 'More than is in stock'}
                    </p>
                  )}
                </div>
                <input
                  className={inputClass()}
                  placeholder="Note (optional)"
                  value={l.note}
                  aria-label={`Note ${i + 1}`}
                  onChange={(e) =>
                    setLines(lines.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))
                  }
                />
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove ${i + 1}`}
                  disabled={lines.length === 1}
                  icon={<Trash2 className="h-4 w-4" />}
                  onClick={() => setLines(lines.filter((_, j) => j !== i))}
                />
              </div>
            );
          })}
        </section>
      ) : (
        <section className="relative overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-100 text-sm">
            <thead className="bg-slate-50 text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Material</th>
                <th className="px-4 py-3 text-right">System stock</th>
                <th className="w-44 px-4 py-3">Counted</th>
                <th className="px-4 py-3 text-right">Difference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {materials.map((m) => {
                const v = counts[m.material.id] ?? '';
                const diff = v.trim() === '' ? null : D(v).minus(m.qty);
                return (
                  <tr key={m.material.id} className={v ? 'bg-brand-light/20' : ''}>
                    <td className="px-4 py-2">
                      <span className="font-semibold text-slate-900">{m.material.name}</span>
                      <span className="ml-2 font-mono text-xs text-slate-400">
                        {m.material.code}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right text-slate-500">
                      {fmtQty(m.qty, m.material.baseUnit)}
                    </td>
                    <td className="px-4 py-2">
                      <div className="relative">
                        <input
                          inputMode="decimal"
                          className={`${inputClass()} h-9 pr-12`}
                          value={v}
                          placeholder="Not counted"
                          aria-label={`Counted ${m.material.name}`}
                          onChange={(e) =>
                            setCounts({ ...counts, [m.material.id]: e.target.value })
                          }
                        />
                        <span className="absolute top-2 right-3 text-xs text-slate-400">
                          {m.material.baseUnit}
                        </span>
                      </div>
                    </td>
                    <td
                      className={`px-4 py-2 text-right font-semibold ${diff === null || diff.isZero() ? 'text-slate-300' : diff.lt(0) ? 'text-rose-600' : 'text-emerald-600'}`}
                    >
                      {diff === null
                        ? '—'
                        : diff.isZero()
                          ? 'No change'
                          : fmtSignedQty(diff.toFixed(), m.material.baseUnit)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            The difference is worked out again when the Manager approves, in case stock moved in
            between.
          </p>
        </section>
      )}
    </div>
  );
};
