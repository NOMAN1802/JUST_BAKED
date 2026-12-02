import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { useEffect } from 'react';
import { useFieldArray, useForm, useWatch, type FieldValues } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { ZodType } from 'zod';
import {
  CHARGE_METHOD_LABELS,
  recipeInputSchema,
  type ExtraCostTypeDto,
  type FoodItemDto,
  type MaterialDto,
  type UnitDto,
} from '@jb/contracts';
import { Button, PageHeader, SelectField, TextField, inputClass } from '@jb/ui';
import { applyFieldErrors, errorMessage } from '@/lib/apiError';
import { D, fmtQty } from '@/lib/num';
import { useListMasterQuery } from '@/services/masterApi';
import {
  useGetRecipeQuery,
  useListRecipesQuery,
  useSaveRecipeMutation,
} from '@/services/productionApi';
import { unitChoices } from './recipeUnits';

interface LineValues {
  ingredientType: 'material' | 'item';
  ingredientId: string;
  qty: string;
  unitId: string;
  fromOilBatch: boolean;
}
interface FormValues extends FieldValues {
  foodItemId: string;
  batchQty: string;
  batchUnitId: string;
  expectedOutput: string;
  note: string;
  lines: LineValues[];
  extraCosts: { extraCostTypeId: string; value: string }[];
}

const emptyLine: LineValues = {
  ingredientType: 'material',
  ingredientId: '',
  qty: '',
  unitId: '',
  fromOilBatch: false,
};

/** FR-RCP-01..03: create or edit a recipe (editing a used recipe saves a new version). */
export const RecipeFormPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: existing } = useGetRecipeQuery({ id: id! }, { skip: !id });
  const all = { all: 'true', active: 'true' } as const;
  const materials = (useListMasterQuery({ resource: 'materials', params: all }).data?.data ??
    []) as unknown as MaterialDto[];
  const items = (useListMasterQuery({ resource: 'food-items', params: all }).data?.data ??
    []) as unknown as FoodItemDto[];
  const units = (useListMasterQuery({ resource: 'units', params: { all: 'true' } }).data?.data ??
    []) as unknown as UnitDto[];
  const costTypes = (
    (useListMasterQuery({ resource: 'extra-cost-types', params: all }).data?.data ??
      []) as unknown as ExtraCostTypeDto[]
  ).filter((t) => t.chargeMethod !== 'monthly_spread');
  const { data: recipes } = useListRecipesQuery({ limit: 200 }, { skip: !!id });
  const [save, saveState] = useSaveRecipeMutation();

  const { register, control, handleSubmit, reset, setValue, setError, formState } =
    useForm<FormValues>({
      resolver: zodResolver(recipeInputSchema as unknown as ZodType<FormValues, FormValues>),
      defaultValues: {
        foodItemId: '',
        batchQty: '1',
        batchUnitId: '',
        expectedOutput: '',
        note: '',
        lines: [emptyLine],
        extraCosts: [],
      },
    });
  const lines = useFieldArray({ control, name: 'lines' });
  const extras = useFieldArray({ control, name: 'extraCosts' });
  const watchedLines = useWatch({ control, name: 'lines' });
  const watchedExtras = useWatch({ control, name: 'extraCosts' });
  const foodItemId = useWatch({ control, name: 'foodItemId' });
  const item = items.find((i) => i.id === foodItemId);

  useEffect(() => {
    if (!existing) return;
    const v = existing.version;
    reset({
      foodItemId: existing.foodItem.id,
      batchQty: v.batchQty,
      batchUnitId: v.batchUnit.id,
      expectedOutput: v.expectedOutput,
      note: v.note ?? '',
      lines: v.lines.map((l) => ({
        ingredientType: l.ingredientType,
        ingredientId: l.ingredient.id,
        qty: l.qty,
        unitId: l.unit.id,
        fromOilBatch: l.fromOilBatch,
      })),
      extraCosts: v.extraCosts.map((x) => ({
        extraCostTypeId: x.extraCostType.id,
        value: x.value,
      })),
    });
  }, [existing, reset]);

  // Default the batch unit to the item's own unit once units are loaded.
  useEffect(() => {
    if (!id && item) setValue('batchUnitId', item.unit.id);
  }, [id, item, setValue]);

  const withRecipe = new Set((recipes?.data ?? []).map((r) => r.foodItem.id));
  const itemOptions = items
    .filter((i) => id || !withRecipe.has(i.id))
    .map((i) => ({ value: i.id, label: `${i.code} · ${i.name}` }));
  const prepared = items.filter((i) => i.isPrepared && i.id !== foodItemId);

  const baseOf = (l: LineValues | undefined) => {
    if (!l?.ingredientId) return null;
    if (l.ingredientType === 'material') {
      const m = materials.find((x) => x.id === l.ingredientId);
      return m
        ? {
            unitId: m.baseUnit.id,
            symbol: m.baseUnit.symbol,
            k: m.countToWeightFactor,
            reusable: m.isReusable,
          }
        : null;
    }
    const it = items.find((x) => x.id === l.ingredientId);
    return it
      ? { unitId: it.unit.id, symbol: it.unit.symbol, k: it.weightPerUnitKg, reusable: false }
      : null;
  };

  const errs = formState.errors as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

  const onSubmit = handleSubmit(async (values) => {
    try {
      const saved = await save({ id, body: values as never }).unwrap();
      toast.success(saved.message ?? 'Recipe saved');
      navigate(`/recipes/${saved.id}`);
    } catch (e) {
      if (!applyFieldErrors(e, setError)) toast.error(errorMessage(e));
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <Link
        to={id ? `/recipes/${id}` : '/recipes'}
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> {id ? existing?.foodItem.name : 'Recipes'}
      </Link>
      <PageHeader
        title={id ? `Edit recipe: ${existing?.foodItem.name ?? ''}` : 'New recipe'}
        description={
          id && existing && existing.version.usedBy > 0
            ? `Version ${existing.version.versionNo} has been used in ${existing.version.usedBy} production${existing.version.usedBy === 1 ? '' : 's'}, so saving creates version ${Math.max(...existing.versions.map((v) => v.versionNo)) + 1}.`
            : 'Quantities are for one batch. Production multiplies them by the number of batches.'
        }
        actions={
          <Button type="submit" loading={saveState.isLoading}>
            Save recipe
          </Button>
        }
      />

      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
        <SelectField
          label="Food item"
          required
          disabled={!!id}
          placeholder="Pick a food item"
          options={itemOptions}
          error={errs.foodItemId?.message}
          {...register('foodItemId')}
        />
        <div className="grid grid-cols-[1fr_6rem] gap-2">
          <TextField
            label="Batch size"
            required
            inputMode="decimal"
            error={errs.batchQty?.message}
            {...register('batchQty')}
          />
          <SelectField
            label="Unit"
            options={units.map((u) => ({ value: u.id, label: u.symbol }))}
            error={errs.batchUnitId?.message}
            {...register('batchUnitId')}
          />
        </div>
        <TextField
          label={`One batch makes${item ? ` (${item.unit.symbol})` : ''}`}
          required
          inputMode="decimal"
          hint="Expected output, used for planned output and yield"
          error={errs.expectedOutput?.message}
          {...register('expectedOutput')}
        />
        <TextField label="Note" error={errs.note?.message} {...register('note')} />
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-slate-900">Ingredients</h2>
            <p className="text-xs text-slate-500">
              Raw materials come from store stock; prepared items (dough, sauce) from finished
              stock.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={<Plus className="h-4 w-4" />}
            onClick={() => lines.append(emptyLine)}
          >
            Add ingredient
          </Button>
        </div>
        {typeof errs.lines?.message === 'string' && (
          <p className="text-sm text-danger">{errs.lines.message}</p>
        )}
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              <tr>
                <th className="py-2 pr-2">Ingredient</th>
                <th className="px-2 py-2">Quantity</th>
                <th className="px-2 py-2">Unit</th>
                <th className="px-2 py-2">From oil batch</th>
                <th />
              </tr>
            </thead>
            <tbody className="align-top">
              {lines.fields.map((f, i) => {
                const l = watchedLines?.[i];
                const base = baseOf(l);
                const choices = base ? unitChoices(units, base.unitId, base.k) : [];
                const per = choices.find((c) => c.unit.id === l?.unitId)?.perUnit;
                const e = errs.lines?.[i] ?? {};
                return (
                  <tr key={f.id} className="border-t border-slate-100">
                    <td className="min-w-64 py-2 pr-2">
                      <select
                        className={inputClass(!!e.ingredientId)}
                        aria-label={`Ingredient ${i + 1}`}
                        value={l?.ingredientId ? `${l.ingredientType}:${l.ingredientId}` : ''}
                        onChange={(ev) => {
                          const [type, ingId] = ev.target.value.split(':') as [
                            'material' | 'item',
                            string,
                          ];
                          setValue(`lines.${i}.ingredientType`, type ?? 'material');
                          setValue(`lines.${i}.ingredientId`, ingId ?? '', {
                            shouldValidate: formState.isSubmitted,
                          });
                          const b = baseOf({
                            ...emptyLine,
                            ingredientType: type,
                            ingredientId: ingId ?? '',
                          });
                          setValue(`lines.${i}.unitId`, b?.unitId ?? '');
                          if (!b?.reusable) setValue(`lines.${i}.fromOilBatch`, false);
                        }}
                      >
                        <option value="">Pick an ingredient</option>
                        <optgroup label="Raw materials">
                          {materials.map((m) => (
                            <option key={m.id} value={`material:${m.id}`}>
                              {m.code} · {m.name}
                            </option>
                          ))}
                        </optgroup>
                        {prepared.length > 0 && (
                          <optgroup label="Prepared items">
                            {prepared.map((it) => (
                              <option key={it.id} value={`item:${it.id}`}>
                                {it.code} · {it.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                      {e.ingredientId && (
                        <p className="mt-1 text-xs text-danger">{e.ingredientId.message}</p>
                      )}
                    </td>
                    <td className="w-32 px-2 py-2">
                      <input
                        inputMode="decimal"
                        className={inputClass(!!e.qty)}
                        aria-label={`Quantity ${i + 1}`}
                        {...register(`lines.${i}.qty`)}
                      />
                      {e.qty ? (
                        <p className="mt-1 text-xs text-danger">{e.qty.message}</p>
                      ) : (
                        base &&
                        per &&
                        l?.qty &&
                        !per.eq(1) && (
                          <p className="mt-1 text-xs text-slate-400">
                            = {fmtQty(D(l.qty).times(per).toFixed(), base.symbol)}
                          </p>
                        )
                      )}
                    </td>
                    <td className="w-28 px-2 py-2">
                      <select
                        className={inputClass(!!e.unitId)}
                        aria-label={`Unit ${i + 1}`}
                        {...register(`lines.${i}.unitId`)}
                        value={l?.unitId ?? ''}
                      >
                        {!base && <option value="">—</option>}
                        {choices.map((c) => (
                          <option key={c.unit.id} value={c.unit.id}>
                            {c.unit.symbol}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="w-36 px-2 py-2 pt-4">
                      {base?.reusable ? (
                        <label className="inline-flex items-center gap-2 text-sm text-slate-600">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-brand"
                            {...register(`lines.${i}.fromOilBatch`)}
                          />
                          Oil batch
                        </label>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                      {e.fromOilBatch && (
                        <p className="mt-1 text-xs text-danger">{e.fromOilBatch.message}</p>
                      )}
                    </td>
                    <td className="w-10 py-2 pl-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ingredient ${i + 1}`}
                        disabled={lines.fields.length === 1}
                        onClick={() => lines.remove(i)}
                        icon={<Trash2 className="h-4 w-4" />}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-slate-900">Default extra costs</h2>
            <p className="text-xs text-slate-500">
              Gas, labour, packaging… Production starts with these and staff can change them.
              Monthly amounts are spread at month end instead.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={<Plus className="h-4 w-4" />}
            disabled={costTypes.length === 0}
            onClick={() => {
              const used = new Set((watchedExtras ?? []).map((x) => x.extraCostTypeId));
              const next = costTypes.find((t) => !used.has(t.id));
              if (next) extras.append({ extraCostTypeId: next.id, value: next.defaultValue });
            }}
          >
            Add cost
          </Button>
        </div>
        {extras.fields.length === 0 && <p className="text-sm text-slate-400">No extra costs</p>}
        {extras.fields.map((f, i) => {
          const t = costTypes.find((x) => x.id === watchedExtras?.[i]?.extraCostTypeId);
          const e = errs.extraCosts?.[i] ?? {};
          return (
            <div
              key={f.id}
              className="grid grid-cols-[1fr_10rem_2.5rem] items-start gap-2 sm:grid-cols-[16rem_10rem_1fr_2.5rem]"
            >
              <select
                className={inputClass(!!e.extraCostTypeId)}
                aria-label={`Extra cost ${i + 1}`}
                {...register(`extraCosts.${i}.extraCostTypeId`, {
                  onChange: (ev) => {
                    const ct = costTypes.find((x) => x.id === ev.target.value);
                    if (ct) setValue(`extraCosts.${i}.value`, ct.defaultValue);
                  },
                })}
              >
                {costTypes.map((ct) => (
                  <option key={ct.id} value={ct.id}>
                    {ct.name}
                  </option>
                ))}
              </select>
              <div>
                <div className="relative">
                  <input
                    inputMode="decimal"
                    className={`${inputClass(!!e.value)} pr-20`}
                    aria-label={`Extra cost value ${i + 1}`}
                    {...register(`extraCosts.${i}.value`)}
                  />
                  <span className="absolute top-2.5 right-3 text-xs text-slate-400">
                    {t?.chargeMethod === 'percent_of_material' ? '%' : '৳/batch'}
                  </span>
                </div>
                {(e.value || e.extraCostTypeId) && (
                  <p className="mt-1 text-xs text-danger">
                    {(e.value ?? e.extraCostTypeId).message}
                  </p>
                )}
              </div>
              <p className="hidden pt-2.5 text-xs text-slate-500 sm:block">
                {t ? CHARGE_METHOD_LABELS[t.chargeMethod] : ''}
              </p>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove extra cost ${i + 1}`}
                onClick={() => extras.remove(i)}
                icon={<Trash2 className="h-4 w-4" />}
              />
            </div>
          );
        })}
      </section>
    </form>
  );
};
