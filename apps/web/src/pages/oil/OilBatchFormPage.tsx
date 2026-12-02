import { ArrowLeft, Send } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { OilBatchDto } from '@jb/contracts';
import { Button, PageHeader, TextField, cn } from '@jb/ui';
import { NumberStepper } from '@/components/NumberStepper';
import { errorMessage, fieldErrors } from '@/lib/apiError';
import { D, fmtQty } from '@/lib/num';
import {
  useGetOilBatchQuery,
  useOilActionMutation,
  useOilOptionsQuery,
  useSaveOilBatchMutation,
} from '@/services/oilApi';

const todayDhaka = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());

/** FR-OIL-01: open an oil batch (kitchen screen). The oil leaves the store when the Manager approves. */
export const OilBatchFormPage = () => {
  const { id } = useParams();
  const { data: existing, error } = useGetOilBatchQuery(id!, { skip: !id });
  if (id && !existing)
    return error ? (
      <p className="text-sm text-danger">{errorMessage(error, 'Oil batch not found')}</p>
    ) : (
      <p className="text-sm text-slate-400">Loading…</p>
    );
  return <OilBatchForm key={existing?.updatedAt ?? 'new'} existing={existing} />;
};

const OilBatchForm = ({ existing }: { existing: OilBatchDto | undefined }) => {
  const navigate = useNavigate();
  const { data: options } = useOilOptionsQuery();
  const [save, saveState] = useSaveOilBatchMutation();
  const [act, actState] = useOilActionMutation();
  const opening = existing?.issues.find((i) => i.kind === 'open');
  const [materialId, setMaterialId] = useState(existing?.material.id ?? '');
  const [qty, setQty] = useState(opening?.qty ?? '');
  const [date, setDate] = useState(existing?.date ?? todayDhaka());
  const [note, setNote] = useState(existing?.note ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const material = options?.materials.find((m) => m.id === materialId);

  const onSave = async (andSubmit: boolean) => {
    setErrors({});
    let saved: { id: string; number: string } | null = null;
    try {
      saved = await save({ id: existing?.id, body: { date, materialId, qty, note } }).unwrap();
      if (andSubmit) await act({ id: saved.id, path: 'submit' }).unwrap();
      toast.success(
        andSubmit ? `${saved.number} sent for approval` : `${saved.number} saved as draft`,
      );
      navigate(`/oil-batches/${saved.id}`);
    } catch (e) {
      if (saved && !existing) {
        toast.error(`${saved.number} was saved as a draft but not sent: ${errorMessage(e)}`);
        navigate(`/oil-batches/${saved.id}`);
        return;
      }
      const f = fieldErrors(e);
      setErrors(f);
      toast.error(Object.keys(f).length ? 'Please check the highlighted fields' : errorMessage(e));
    }
  };

  if (existing && !['draft', 'rejected'].includes(existing.status))
    return (
      <p className="text-sm text-slate-500">
        This oil batch is {existing.status} and can no longer be changed.
      </p>
    );

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link
        to={existing ? `/oil-batches/${existing.id}` : '/oil-batches'}
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> {existing?.number ?? 'Oil batches'}
      </Link>
      <PageHeader
        title={existing ? `Edit ${existing.number}` : 'Open an oil batch'}
        description="Take oil from the store once; the productions that fry in it share its cost."
      />
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-slate-900">Which oil?</h2>
        {options && options.materials.length === 0 && (
          <p className="text-sm text-slate-500">
            No material is marked as reusable. Ask the Admin to set it in Setup → Raw materials.
          </p>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          {options?.materials.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMaterialId(m.id)}
              className={cn(
                'min-h-16 rounded-xl border p-3 text-left transition',
                m.id === materialId
                  ? 'border-brand bg-brand-light/50'
                  : 'border-slate-200 bg-white hover:border-brand',
              )}
            >
              <span className="block font-semibold text-slate-900">{m.name}</span>
              <span className="block text-xs text-slate-500">
                {fmtQty(m.inStock, m.unit)} in the store
              </span>
            </button>
          ))}
        </div>
        {errors.materialId && <p className="text-xs text-danger">{errors.materialId}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberStepper
            label="Quantity"
            value={qty}
            onChange={setQty}
            unit={material?.unit}
            step="0.5"
            error={errors.qty}
            hint={
              material && D(qty).gt(material.inStock)
                ? `Only ${fmtQty(material.inStock, material.unit)} in the store`
                : undefined
            }
          />
          <TextField
            label="Date"
            type="date"
            value={date}
            max={todayDhaka()}
            error={errors.date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </div>
        <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
      </section>
      <div className="sticky bottom-0 z-20 flex justify-end gap-3 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-card backdrop-blur">
        <Button
          variant="secondary"
          size="lg"
          disabled={!materialId}
          loading={saveState.isLoading && !actState.isLoading}
          onClick={() => void onSave(false)}
        >
          Save draft
        </Button>
        <Button
          size="lg"
          icon={<Send className="h-5 w-5" />}
          disabled={!materialId}
          loading={actState.isLoading}
          onClick={() => void onSave(true)}
        >
          Send for approval
        </Button>
      </div>
    </div>
  );
};
