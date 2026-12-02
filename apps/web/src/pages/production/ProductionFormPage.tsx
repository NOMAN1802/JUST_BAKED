import { ArrowLeft, Droplets, Plus, Search, Send, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { IngredientRef, ProductionDto, ProductionInput } from '@jb/contracts';
import { Button, PageHeader, TextField, cn, inputClass } from '@jb/ui';
import { NumberStepper } from '@/components/NumberStepper';
import { errorMessage, fieldErrors } from '@/lib/apiError';
import { D, fmtQty } from '@/lib/num';
import {
  useGetProductionQuery,
  useProductionActionMutation,
  useProductionOptionsQuery,
  useSaveProductionMutation,
} from '@/services/productionApi';

const todayDhaka = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());

interface RecipeLine {
  id: string;
  ingredient: IngredientRef;
  ingredientType: 'material' | 'item';
  perBatchQty: string;
  fromOilBatch: boolean;
}

/**
 * FR-PRD-01..07, NFR-08: the kitchen's one-screen production entry. Pick the item, set batches and
 * output with big steppers, change any ingredient that differs from plan, and send.
 */
export const ProductionFormPage = () => {
  const { id } = useParams();
  const { data: existing, error } = useGetProductionQuery(id!, { skip: !id });
  if (id && !existing)
    return error ? (
      <p className="text-sm text-danger">{errorMessage(error, 'Production not found')}</p>
    ) : (
      <p className="text-sm text-slate-400">Loading…</p>
    );
  return <ProductionForm key={existing?.updatedAt ?? 'new'} existing={existing} />;
};

const ProductionForm = ({ existing }: { existing: ProductionDto | undefined }) => {
  const id = existing?.id;
  const navigate = useNavigate();
  const { data: options, isLoading } = useProductionOptionsQuery();
  const [save, saveState] = useSaveProductionMutation();
  const [act, actState] = useProductionActionMutation();

  const [date, setDate] = useState(existing?.date ?? todayDhaka());
  const [itemId, setItemId] = useState(existing?.foodItem.id ?? '');
  const [search, setSearch] = useState('');
  const [batches, setBatches] = useState(existing?.batches ?? '1');
  const [output, setOutput] = useState(existing?.actualOutput ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [actual, setActual] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (existing?.lines ?? [])
        .filter((l) => !D(l.actualQty).eq(l.plannedQty))
        .map((l) => [l.recipeLineId!, l.actualQty]),
    ),
  );
  const [reasons, setReasons] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (existing?.lines ?? [])
        .filter((l) => l.varianceReason)
        .map((l) => [l.recipeLineId!, l.varianceReason!]),
    ),
  );
  const [extras, setExtras] = useState<{ extraCostTypeId: string; value: string }[] | null>(
    existing
      ? existing.extraCosts.map((x) => ({ extraCostTypeId: x.extraCostType.id, value: x.value }))
      : null,
  );
  const [oilBatchId, setOilBatchId] = useState(existing?.oilBatch?.id ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const item = options?.items.find((i) => i.id === itemId);
  const keepsOwnVersion = !!existing && existing.foodItem.id === itemId;

  // A draft keeps the recipe version it was made with; a new pick uses the active version.
  const recipeLines: RecipeLine[] = useMemo(() => {
    if (keepsOwnVersion)
      return existing.lines.map((l) => ({
        id: l.recipeLineId!,
        ingredient: l.ingredient,
        ingredientType: l.ingredientType,
        perBatchQty: D(l.plannedQty).dividedBy(existing.batches).toFixed(),
        fromOilBatch: l.fromOilBatch,
      }));
    return item?.recipe.lines ?? [];
  }, [keepsOwnVersion, existing, item]);

  const expected = keepsOwnVersion ? existing.recipe.expectedOutput : item?.recipe.expectedOutput;
  const unit = keepsOwnVersion ? existing.foodItem.unit : item?.unit;
  const planned = expected ? D(expected).times(D(batches)) : null;
  const yieldPct =
    planned && planned.gt(0) && D(output).gt(0) ? D(output).dividedBy(planned).times(100) : null;
  const pct = options?.varianceReasonPct ?? 5;
  const extraList =
    extras ?? (keepsOwnVersion ? [] : (item?.recipe.extraCosts ?? []).map((x) => ({ ...x })));
  const sectionId = item?.section.id ?? existing?.section.id;
  const costTypes = (options?.extraCostTypes ?? []).filter(
    (t) => t.sectionIds.length === 0 || (sectionId && t.sectionIds.includes(sectionId)),
  );

  const pick = (newId: string) => {
    setItemId(newId);
    setActual({});
    setReasons({});
    setExtras(null);
    setOilBatchId('');
    setErrors({});
  };

  const oilLines = recipeLines.filter((l) => l.fromOilBatch);
  const oilBatches = (options?.oilBatches ?? []).filter((b) =>
    oilLines.every((l) => l.ingredient.id === b.materialId),
  );
  const plannedQty = (l: RecipeLine) => D(l.perBatchQty).times(D(batches)).toDecimalPlaces(3);
  const actualQty = (l: RecipeLine) => actual[l.id] ?? plannedQty(l).toFixed();
  const needsReason = (l: RecipeLine) => {
    const p = plannedQty(l);
    const a = D(actualQty(l));
    return p.isZero() ? !a.isZero() : a.minus(p).abs().dividedBy(p).times(100).gt(pct);
  };

  const body = (): ProductionInput => ({
    date,
    foodItemId: itemId,
    ...(keepsOwnVersion ? { recipeVersionId: existing.recipe.versionId } : {}),
    oilBatchId: oilLines.length ? oilBatchId || null : null,
    batches,
    actualOutput: output,
    note,
    lines: recipeLines.map((l) => ({
      recipeLineId: l.id,
      actualQty: actualQty(l),
      varianceReason: needsReason(l) ? (reasons[l.id] ?? '') : null,
    })),
    extraCosts: extraList,
  });

  const onSave = async (andSubmit: boolean) => {
    setErrors({});
    if (andSubmit && !D(output).gt(0)) {
      setErrors({ actualOutput: 'Enter how much was made' });
      return;
    }
    if (andSubmit && oilLines.length && !oilBatchId) {
      setErrors({ oilBatchId: 'Pick the oil batch you fried in' });
      toast.error('Pick the oil batch you fried in');
      return;
    }
    let saved: { id: string; number: string } | null = null;
    try {
      saved = await save({ id, body: body() }).unwrap();
      if (andSubmit) {
        await act({ id: saved.id, action: 'submit' }).unwrap();
        toast.success(`${saved.number} sent for approval`);
      } else toast.success(`${saved.number} saved as draft`);
      navigate(`/production/${saved.id}`);
    } catch (e) {
      // Saved but not sent: open the draft, so trying again does not create a second one.
      if (saved && !id) {
        toast.error(`${saved.number} was saved as a draft but not sent: ${errorMessage(e)}`);
        navigate(`/production/${saved.id}/edit`);
        return;
      }
      const f = fieldErrors(e);
      setErrors(f);
      if (!Object.keys(f).length) toast.error(errorMessage(e));
      else toast.error('Please check the highlighted fields');
    }
  };

  if (id && existing && !['draft', 'rejected'].includes(existing.status)) {
    return (
      <p className="text-sm text-slate-500">
        This production is {existing.status} and can no longer be changed.
      </p>
    );
  }

  const found = (options?.items ?? []).filter((i) =>
    `${i.code} ${i.name}`.toLowerCase().includes(search.trim().toLowerCase()),
  );

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link
        to={id ? `/production/${id}` : '/production'}
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> {id ? existing?.number : 'Production'}
      </Link>
      <PageHeader
        title={id ? `Edit ${existing?.number ?? 'production'}` : 'New production'}
        description="Ingredients are filled in from the recipe. Change only what was different."
      />

      {!itemId ? (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">What did you make?</h2>
          <div className="relative">
            <Search className="absolute top-3.5 left-3 h-5 w-5 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search food item"
              className={`${inputClass()} h-12 pl-10 text-base`}
              aria-label="Search food item"
            />
          </div>
          {isLoading && <p className="text-sm text-slate-400">Loading…</p>}
          {options && options.items.length === 0 && (
            <p className="text-sm text-slate-500">
              No food item has an active recipe yet. Ask the Admin or Manager to add recipes first.
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {found.map((i) => (
              <button
                key={i.id}
                type="button"
                onClick={() => pick(i.id)}
                className="min-h-16 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-brand hover:bg-brand-light/40"
              >
                <span className="block font-semibold text-slate-900">{i.name}</span>
                <span className="block text-xs text-slate-500">
                  {i.section.name} · {fmtQty(i.recipe.expectedOutput, i.unit)} per batch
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
                <p className="text-xs font-bold tracking-wider text-slate-400 uppercase">Making</p>
                <h2 className="text-xl font-bold text-slate-900">
                  {item?.name ?? existing?.foodItem.name}
                </h2>
                <p className="text-sm text-slate-500">
                  Recipe v{keepsOwnVersion ? existing.recipe.versionNo : item?.recipe.versionNo} ·{' '}
                  {fmtQty(expected ?? '0', unit)} per batch
                </p>
              </div>
              <div className="flex items-end gap-3">
                <div className="w-44">
                  <TextField
                    label="Date"
                    type="date"
                    value={date}
                    max={todayDhaka()}
                    error={errors.date}
                    onChange={(e) => e.target.value && setDate(e.target.value)}
                  />
                </div>
                <Button variant="secondary" size="lg" onClick={() => pick('')}>
                  Change item
                </Button>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberStepper
                label="Number of batches"
                value={batches}
                onChange={setBatches}
                step="0.5"
                min="0.5"
                hint={planned ? `Plan: ${fmtQty(planned.toFixed(), unit)}` : undefined}
                error={errors.batches}
              />
              <NumberStepper
                label="Actual output"
                value={output}
                onChange={setOutput}
                unit={unit}
                error={errors.actualOutput}
                hint={
                  yieldPct
                    ? `Yield ${yieldPct.toDecimalPlaces(1).toFixed()}% of plan`
                    : 'How much was actually made'
                }
              />
            </div>
            {yieldPct && (
              <div className="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                <div
                  className={cn(
                    'h-full rounded-full',
                    yieldPct.lt(95) ? 'bg-warning' : 'bg-success',
                  )}
                  style={{ width: `${Math.min(100, yieldPct.toNumber())}%` }}
                />
              </div>
            )}
          </section>

          {oilLines.length > 0 && (
            <section className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm">
              <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                <Droplets className="h-5 w-5 text-amber-600" /> Which oil batch did you fry in?
              </h2>
              {oilBatches.length === 0 && (
                <p className="text-sm text-amber-800">
                  No open oil batch for {oilLines[0]!.ingredient.name}.{' '}
                  <Link to="/oil-batches/new" className="font-semibold underline">
                    Open one
                  </Link>{' '}
                  first; you can save this as a draft meanwhile.
                </p>
              )}
              <div className="grid gap-2 sm:grid-cols-3">
                {oilBatches.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setOilBatchId(b.id)}
                    className={cn(
                      'min-h-12 rounded-xl border px-3 text-left text-sm font-semibold',
                      b.id === oilBatchId
                        ? 'border-brand bg-brand-light/60 text-brand-dark'
                        : 'border-slate-200 bg-white text-slate-700',
                    )}
                  >
                    {b.number}
                    <span className="block text-xs font-normal text-slate-500">
                      opened {b.date.split('-').reverse().join('/')}
                    </span>
                  </button>
                ))}
              </div>
              {errors.oilBatchId && <p className="text-xs text-danger">{errors.oilBatchId}</p>}
            </section>
          )}

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-slate-900">Ingredients used</h2>
            <ul className="divide-y divide-slate-100">
              {recipeLines.map((l, i) => {
                const p = plannedQty(l);
                const a = D(actualQty(l));
                const off = p.gt(0) ? a.minus(p).dividedBy(p).times(100) : null;
                const reasonErr = errors[`lines.${i}.varianceReason`];
                return (
                  <li
                    key={l.id}
                    className="grid gap-3 py-3 sm:grid-cols-[1fr_14rem] sm:items-center"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {l.ingredient.name}
                        {l.fromOilBatch && (
                          <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                            <Droplets className="h-3 w-3" /> From oil batch
                          </span>
                        )}
                        {l.ingredientType === 'item' && (
                          <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                            Prepared item
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">
                        Plan {fmtQty(p.toFixed(), l.ingredient.unit)}
                        {off && !off.isZero() && (
                          <span
                            className={cn(
                              'ml-2 font-semibold',
                              needsReason(l) ? 'text-amber-600' : 'text-slate-500',
                            )}
                          >
                            {off.gt(0) ? '+' : ''}
                            {off.toDecimalPlaces(1).toFixed()}%
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex h-12 items-center rounded-xl border border-slate-300 bg-white px-3 focus-within:ring-2 focus-within:ring-brand/30">
                      <input
                        inputMode="decimal"
                        aria-label={`Actual ${l.ingredient.name}`}
                        value={actualQty(l)}
                        onChange={(e) =>
                          setActual((s) => ({ ...s, [l.id]: e.target.value.replace(',', '.') }))
                        }
                        className="w-full min-w-0 bg-transparent text-right text-lg font-semibold outline-none"
                      />
                      <span className="ml-2 text-sm text-slate-400">{l.ingredient.unit}</span>
                    </div>
                    {(needsReason(l) || reasonErr) && (
                      <div className="sm:col-span-2">
                        <input
                          className={`${inputClass(!!reasonErr)} h-12`}
                          placeholder={`Why is it more than ${pct}% off plan?`}
                          aria-label={`Reason for ${l.ingredient.name}`}
                          value={reasons[l.id] ?? ''}
                          onChange={(e) => setReasons((s) => ({ ...s, [l.id]: e.target.value }))}
                        />
                        {reasonErr && <p className="mt-1 text-xs text-danger">{reasonErr}</p>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Extra costs</h2>
              <Button
                variant="secondary"
                icon={<Plus className="h-4 w-4" />}
                disabled={costTypes.every((t) => extraList.some((x) => x.extraCostTypeId === t.id))}
                onClick={() => {
                  const next = costTypes.find(
                    (t) => !extraList.some((x) => x.extraCostTypeId === t.id),
                  );
                  if (next)
                    setExtras([
                      ...extraList,
                      { extraCostTypeId: next.id, value: next.defaultValue },
                    ]);
                }}
              >
                Add
              </Button>
            </div>
            {extraList.length === 0 && <p className="text-sm text-slate-400">No extra costs</p>}
            {extraList.map((x, i) => {
              const t = options?.extraCostTypes.find((ct) => ct.id === x.extraCostTypeId);
              return (
                <div
                  key={x.extraCostTypeId}
                  className="grid grid-cols-[1fr_9rem_3rem] items-center gap-2"
                >
                  <p className="font-medium text-slate-800">{t?.name ?? 'Extra cost'}</p>
                  <div className="flex h-12 items-center rounded-xl border border-slate-300 bg-white px-3">
                    <input
                      inputMode="decimal"
                      aria-label={`${t?.name ?? 'Extra cost'} value`}
                      value={x.value}
                      onChange={(e) =>
                        setExtras(
                          extraList.map((y, j) => (j === i ? { ...y, value: e.target.value } : y)),
                        )
                      }
                      className="w-full min-w-0 bg-transparent text-right font-semibold outline-none"
                    />
                    <span className="ml-1 text-xs text-slate-400">
                      {t?.chargeMethod === 'percent_of_material' ? '%' : '৳/batch'}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="lg"
                    aria-label={`Remove ${t?.name ?? 'extra cost'}`}
                    icon={<Trash2 className="h-5 w-5" />}
                    onClick={() => setExtras(extraList.filter((_, j) => j !== i))}
                  />
                </div>
              );
            })}
            <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
          </section>

          <div className="sticky bottom-0 z-20 -mx-1 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-card backdrop-blur">
            <div className="flex justify-end gap-3">
              <Button
                variant="secondary"
                size="lg"
                loading={saveState.isLoading && !actState.isLoading}
                onClick={() => void onSave(false)}
              >
                Save draft
              </Button>
              <Button
                size="lg"
                icon={<Send className="h-5 w-5" />}
                loading={actState.isLoading}
                onClick={() => void onSave(true)}
              >
                Send for approval
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
