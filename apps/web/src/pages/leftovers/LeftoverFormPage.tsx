import { ArrowLeft, Search } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button, PageHeader, SelectField, TextField, cn, inputClass } from '@jb/ui';
import { NumberStepper } from '@/components/NumberStepper';
import { errorMessage, fieldErrors } from '@/lib/apiError';
import { D, fmtQty } from '@/lib/num';
import { useLeftoverOptionsQuery, useSaveLeftoverMutation } from '@/services/oilApi';

const todayDhaka = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());

/** FR-LFT-01..04: kitchen screen for day-end leftovers. */
export const LeftoverFormPage = () => {
  const navigate = useNavigate();
  const { data: options, isLoading } = useLeftoverOptionsQuery();
  const [save, state] = useSaveLeftoverMutation();
  const [search, setSearch] = useState('');
  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState('1');
  const [actionId, setActionId] = useState('');
  const [convertToItemId, setConvertTo] = useState('');
  const [convertQty, setConvertQty] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayDhaka());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const item = options?.items.find((i) => i.id === itemId);
  const action = options?.actions.find((a) => a.id === actionId);
  const target = options?.preparedItems.find((i) => i.id === convertToItemId);

  const submit = async () => {
    setErrors({});
    try {
      const r = await save({
        date,
        foodItemId: itemId,
        qty,
        actionId,
        convertToItemId: action?.effect === 'convert_to_item' ? convertToItemId : null,
        convertQty: action?.effect === 'convert_to_item' ? convertQty : null,
        note,
      }).unwrap();
      toast.success(r.message ?? 'Saved');
      navigate(`/leftovers/${r.id}`);
    } catch (e) {
      const f = fieldErrors(e);
      setErrors(f);
      toast.error(Object.keys(f).length ? 'Please check the highlighted fields' : errorMessage(e));
    }
  };

  const found = (options?.items ?? []).filter((i) =>
    `${i.code} ${i.name}`.toLowerCase().includes(search.trim().toLowerCase()),
  );

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link
        to="/leftovers"
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> Leftovers
      </Link>
      <PageHeader
        title="Record a leftover"
        description={
          options
            ? `Entries worth more than ৳${options.approvalValue} wait for the Manager before stock changes.`
            : undefined
        }
      />
      {!item ? (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">What is left?</h2>
          <div className="relative">
            <Search className="absolute top-3.5 left-3 h-5 w-5 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search food item"
              aria-label="Search food item"
              className={`${inputClass()} h-12 pl-10 text-base`}
            />
          </div>
          {isLoading && <p className="text-sm text-slate-400">Loading…</p>}
          {options && options.items.length === 0 && (
            <p className="text-sm text-slate-500">Nothing is in finished stock.</p>
          )}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {found.map((i) => (
              <button
                key={i.id}
                type="button"
                onClick={() => setItemId(i.id)}
                className="min-h-16 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-brand hover:bg-brand-light/40"
              >
                <span className="block font-semibold text-slate-900">{i.name}</span>
                <span className="block text-xs text-slate-500">
                  {fmtQty(i.inStock, i.unit)} in stock
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <>
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold tracking-wider text-slate-400 uppercase">
                  Leftover
                </p>
                <h2 className="text-xl font-bold text-slate-900">{item.name}</h2>
                <p className="text-sm text-slate-500">
                  {fmtQty(item.inStock, item.unit)} in finished stock
                </p>
              </div>
              <Button variant="secondary" size="lg" onClick={() => setItemId('')}>
                Change item
              </Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberStepper
                label="Quantity left"
                value={qty}
                onChange={setQty}
                unit={item.unit}
                error={errors.qty}
                hint={
                  D(qty).gt(item.inStock)
                    ? `Only ${fmtQty(item.inStock, item.unit)} in stock`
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
          </section>
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-slate-900">What happens to it?</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {options?.actions.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setActionId(a.id)}
                  className={cn(
                    'min-h-14 rounded-xl border px-3 text-left font-semibold',
                    a.id === actionId
                      ? 'border-brand bg-brand-light/50 text-brand-dark'
                      : 'border-slate-200 text-slate-700 hover:border-brand',
                  )}
                >
                  {a.name}
                </button>
              ))}
            </div>
            {errors.actionId && <p className="text-xs text-danger">{errors.actionId}</p>}
            {action?.effect === 'convert_to_item' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  label="Becomes"
                  placeholder="Pick a prepared item"
                  options={(options?.preparedItems ?? [])
                    .filter((p) => p.id !== item.id)
                    .map((p) => ({ value: p.id, label: p.name }))}
                  value={convertToItemId}
                  onChange={(e) => setConvertTo(e.target.value)}
                />
                <NumberStepper
                  label="Quantity made"
                  value={convertQty}
                  onChange={setConvertQty}
                  unit={target?.unit}
                  step="0.5"
                />
              </div>
            )}
            <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
          </section>
          <div className="sticky bottom-0 z-20 flex justify-end rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-card backdrop-blur">
            <Button
              size="lg"
              disabled={!actionId}
              loading={state.isLoading}
              onClick={() => void submit()}
            >
              Save leftover
            </Button>
          </div>
        </>
      )}
    </div>
  );
};
