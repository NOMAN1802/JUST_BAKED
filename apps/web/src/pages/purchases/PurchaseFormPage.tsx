import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Paperclip, Plus, Send, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useFieldArray, useForm, useWatch, type FieldValues } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { ZodType } from 'zod';
import { CHARGE_KINDS, purchaseInputSchema, type MaterialDto, type UnitDto } from '@jb/contracts';
import { Button, PageHeader, SelectField, TextField, formatMoney, inputClass } from '@jb/ui';
import { applyFieldErrors, errorMessage } from '@/lib/apiError';
import { ATTACHMENT_ACCEPT, attachmentProblem, formatBytes, readAsBase64 } from '@/lib/files';
import { D, fmtQty } from '@/lib/num';
import { useListMasterQuery } from '@/services/masterApi';
import {
  useGetPurchaseQuery,
  usePurchaseActionMutation,
  useSaveAttachmentMutation,
  useSavePurchaseMutation,
} from '@/services/purchasesApi';

const todayDhaka = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());

interface LineValues {
  materialId: string;
  unitId: string;
  qty: string;
  unitPrice: string;
}
interface FormValues extends FieldValues {
  date: string;
  supplierId: string;
  invoiceNo: string;
  note: string;
  lines: LineValues[];
  charges: { kind: string; label: string; amount: string }[];
}

const emptyLine: LineValues = { materialId: '', unitId: '', qty: '', unitPrice: '' };

/** Base units in one purchase unit, for the "= 20 kg" preview (the API does the real conversion). */
const perUnit = (
  unit: UnitDto | undefined,
  material: MaterialDto | undefined,
  units: UnitDto[],
) => {
  if (!unit || !material) return null;
  const base = units.find((u) => u.id === material.baseUnit.id);
  if (!base) return null;
  if (unit.dimension === base.dimension) return D(unit.factor).dividedBy(base.factor);
  if (!material.countToWeightFactor) return null;
  const k = D(material.countToWeightFactor);
  return unit.dimension === 'count'
    ? D(unit.factor).times(k).dividedBy(base.factor)
    : D(unit.factor).dividedBy(k).dividedBy(base.factor);
};

/** FR-PUR-01/02: create or edit a draft purchase. */
export const PurchaseFormPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: existing } = useGetPurchaseQuery(id!, { skip: !id });
  const { data: materialsRes } = useListMasterQuery({
    resource: 'materials',
    params: { all: 'true', active: 'true' },
  });
  const { data: unitsRes } = useListMasterQuery({ resource: 'units', params: { all: 'true' } });
  const { data: suppliersRes } = useListMasterQuery({
    resource: 'suppliers',
    params: { all: 'true', active: 'true' },
  });
  const materials = (materialsRes?.data ?? []) as unknown as MaterialDto[];
  const units = (unitsRes?.data ?? []) as unknown as UnitDto[];
  const [save, saveState] = useSavePurchaseMutation();
  const [act, actState] = usePurchaseActionMutation();
  const [saveAttachment, attachState] = useSaveAttachmentMutation();
  /** FR-PUR-01: the file to attach when the purchase is saved. */
  const [file, setFile] = useState<File | null>(null);

  const { register, control, handleSubmit, reset, setValue, setError, formState } =
    useForm<FormValues>({
      resolver: zodResolver(purchaseInputSchema as unknown as ZodType<FormValues, FormValues>),
      defaultValues: {
        date: todayDhaka(),
        supplierId: '',
        invoiceNo: '',
        note: '',
        lines: [emptyLine],
        charges: [],
      },
    });
  const lines = useFieldArray({ control, name: 'lines' });
  const charges = useFieldArray({ control, name: 'charges' });
  const watchedLines = useWatch({ control, name: 'lines' });
  const watchedCharges = useWatch({ control, name: 'charges' });

  useEffect(() => {
    if (!existing) return;
    reset({
      date: existing.date,
      supplierId: existing.supplier.id,
      invoiceNo: existing.invoiceNo ?? '',
      note: existing.note ?? '',
      lines: existing.lines.map((l) => ({
        materialId: l.material.id,
        unitId: l.unit.id,
        qty: l.qty,
        unitPrice: l.unitPrice,
      })),
      charges: existing.charges.map((c) => ({
        kind: c.kind,
        label: c.label ?? '',
        amount: c.amount,
      })),
    });
  }, [existing, reset]);

  const totals = useMemo(() => {
    const subtotal = (watchedLines ?? []).reduce(
      (a, l) => a.plus(D(l.qty).times(D(l.unitPrice))),
      D(0),
    );
    const extra = (watchedCharges ?? []).reduce((a, c) => a.plus(D(c.amount)), D(0));
    return { subtotal, extra, total: subtotal.plus(extra) };
  }, [watchedLines, watchedCharges]);

  const errs = formState.errors as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    const problem = attachmentProblem(f);
    if (problem) toast.error(problem);
    else setFile(f);
  };

  const onSave = (andSubmit: boolean) =>
    handleSubmit(async (values) => {
      try {
        const saved = await save({ id, body: values as never }).unwrap();
        if (file) {
          try {
            await saveAttachment({
              id: saved.id,
              body: { fileName: file.name, content: await readAsBase64(file) },
            }).unwrap();
          } catch (e) {
            // Saved, but not sent: the attachment can be added again on the purchase page.
            toast.error(`${saved.number} saved as draft, but the attachment was not: ${errorMessage(e)}`);
            navigate(`/purchases/${saved.id}`);
            return;
          }
        }
        if (andSubmit) {
          await act({ id: saved.id, action: 'submit' }).unwrap();
          toast.success(`${saved.number} sent for approval`);
        } else {
          toast.success(`${saved.number} saved as draft`);
        }
        navigate(`/purchases/${saved.id}`);
      } catch (e) {
        if (!applyFieldErrors(e, setError)) toast.error(errorMessage(e));
      }
    });

  if (id && existing && !['draft', 'rejected'].includes(existing.status)) {
    return (
      <p className="text-sm text-slate-500">
        This purchase is {existing.status} and can no longer be edited.
      </p>
    );
  }

  return (
    <form onSubmit={onSave(false)} className="space-y-6" noValidate>
      <Link
        to={id ? `/purchases/${id}` : '/purchases'}
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> {id ? existing?.number : 'Purchases'}
      </Link>
      <PageHeader
        title={id ? `Edit ${existing?.number ?? 'purchase'}` : 'New purchase'}
        description="Enter what you bought and the price you paid. Extra charges are spread over the items by value."
        actions={
          <>
            <Button
              type="submit"
              variant="secondary"
              loading={(saveState.isLoading || attachState.isLoading) && !actState.isLoading}
            >
              Save draft
            </Button>
            <Button
              icon={<Send className="h-4 w-4" />}
              onClick={onSave(true)}
              loading={actState.isLoading}
              disabled={saveState.isLoading || attachState.isLoading}
            >
              Save and send for approval
            </Button>
          </>
        }
      />

      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
        <TextField
          label="Date"
          type="date"
          required
          max={todayDhaka()}
          error={errs.date?.message}
          {...register('date')}
        />
        <SelectField
          label="Supplier"
          required
          placeholder="Pick a supplier"
          options={(suppliersRes?.data ?? []).map((s) => ({ value: s.id, label: String(s.name) }))}
          error={errs.supplierId?.message}
          {...register('supplierId')}
        />
        <TextField
          label="Invoice number"
          error={errs.invoiceNo?.message}
          {...register('invoiceNo')}
        />
        <TextField label="Note" error={errs.note?.message} {...register('note')} />
        <div className="sm:col-span-2 lg:col-span-4">
          <p className="mb-1 text-sm font-medium text-slate-700">Attachment (optional)</p>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 font-semibold text-slate-700 hover:border-brand focus-within:ring-2 focus-within:ring-brand">
              <Paperclip className="h-4 w-4" />
              {file ? 'Choose another file' : 'Choose file'}
              <input
                type="file"
                accept={ATTACHMENT_ACCEPT}
                className="sr-only"
                aria-label="Attachment (optional)"
                onChange={(e) => {
                  pickFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            {file ? (
              <span className="inline-flex items-center gap-2 text-slate-700">
                <span className="font-semibold break-all">{file.name}</span>
                <span className="text-slate-400">{formatBytes(file.size)}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Do not attach this file"
                  icon={<X className="h-4 w-4" />}
                  onClick={() => setFile(null)}
                />
              </span>
            ) : existing?.attachment ? (
              <span className="text-slate-500">
                Attached: <span className="font-semibold">{existing.attachment.fileName}</span>.
                A new file replaces it.
              </span>
            ) : (
              <span className="text-slate-400">
                The supplier’s invoice or receipt: PDF, JPEG or PNG, up to 5 MB.
              </span>
            )}
          </div>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">Items</h2>
          <Button
            variant="secondary"
            size="sm"
            icon={<Plus className="h-4 w-4" />}
            onClick={() => lines.append(emptyLine)}
          >
            Add item
          </Button>
        </div>
        {typeof errs.lines?.message === 'string' && (
          <p className="text-sm text-danger">{errs.lines.message}</p>
        )}
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              <tr>
                <th className="py-2 pr-2">Material</th>
                <th className="px-2 py-2">Unit</th>
                <th className="px-2 py-2">Quantity</th>
                <th className="px-2 py-2">Price per unit (৳)</th>
                <th className="px-2 py-2 text-right">Amount</th>
                <th />
              </tr>
            </thead>
            <tbody className="align-top">
              {lines.fields.map((f, i) => {
                const l = watchedLines?.[i];
                const material = materials.find((m) => m.id === l?.materialId);
                const unitOptions = material
                  ? [
                      material.baseUnit,
                      ...material.purchaseUnits.filter((u) => u.id !== material.baseUnit.id),
                    ].map((u) => ({ value: u.id, label: u.symbol }))
                  : [];
                const factor = perUnit(
                  units.find((u) => u.id === l?.unitId),
                  material,
                  units,
                );
                const lineErr = errs.lines?.[i] ?? {};
                return (
                  <tr key={f.id} className="border-t border-slate-100">
                    <td className="min-w-56 py-2 pr-2">
                      <select
                        className={inputClass(!!lineErr.materialId)}
                        aria-label={`Material ${i + 1}`}
                        {...register(`lines.${i}.materialId`, {
                          onChange: (e) => {
                            const m = materials.find((x) => x.id === e.target.value);
                            if (m) setValue(`lines.${i}.unitId`, m.baseUnit.id);
                          },
                        })}
                      >
                        <option value="">Pick a material</option>
                        {materials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.code} · {m.name}
                          </option>
                        ))}
                      </select>
                      {lineErr.materialId && (
                        <p className="mt-1 text-xs text-danger">{lineErr.materialId.message}</p>
                      )}
                    </td>
                    <td className="w-24 px-2 py-2">
                      <select
                        className={inputClass(!!lineErr.unitId)}
                        aria-label={`Unit ${i + 1}`}
                        {...register(`lines.${i}.unitId`)}
                      >
                        {!material && <option value="">—</option>}
                        {unitOptions.map((u) => (
                          <option key={u.value} value={u.value}>
                            {u.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="w-32 px-2 py-2">
                      <input
                        inputMode="decimal"
                        className={inputClass(!!lineErr.qty)}
                        aria-label={`Quantity ${i + 1}`}
                        {...register(`lines.${i}.qty`)}
                      />
                      {lineErr.qty ? (
                        <p className="mt-1 text-xs text-danger">{lineErr.qty.message}</p>
                      ) : (
                        material &&
                        factor &&
                        l?.qty &&
                        !factor.eq(1) && (
                          <p className="mt-1 text-xs text-slate-400">
                            = {fmtQty(D(l.qty).times(factor).toFixed(), material.baseUnit.symbol)}
                          </p>
                        )
                      )}
                    </td>
                    <td className="w-36 px-2 py-2">
                      <input
                        inputMode="decimal"
                        className={inputClass(!!lineErr.unitPrice)}
                        aria-label={`Price ${i + 1}`}
                        {...register(`lines.${i}.unitPrice`)}
                      />
                      {lineErr.unitPrice && (
                        <p className="mt-1 text-xs text-danger">{lineErr.unitPrice.message}</p>
                      )}
                    </td>
                    <td className="w-32 px-2 py-2 pt-4 text-right font-semibold text-slate-800">
                      {formatMoney(D(l?.qty).times(D(l?.unitPrice)).toFixed(2))}
                    </td>
                    <td className="w-10 py-2 pl-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove item ${i + 1}`}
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

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-slate-900">Extra charges</h2>
              <p className="text-xs text-slate-500">
                Transport, labour and other costs become part of each item’s cost.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => charges.append({ kind: 'transport', label: '', amount: '' })}
            >
              Add charge
            </Button>
          </div>
          {charges.fields.length === 0 && (
            <p className="text-sm text-slate-400">No extra charges</p>
          )}
          {charges.fields.map((f, i) => {
            const e = errs.charges?.[i] ?? {};
            return (
              <div key={f.id} className="grid grid-cols-[8rem_1fr_8rem_2.5rem] items-start gap-2">
                <select
                  className={inputClass()}
                  aria-label={`Charge type ${i + 1}`}
                  {...register(`charges.${i}.kind`)}
                >
                  {CHARGE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {k[0]!.toUpperCase() + k.slice(1)}
                    </option>
                  ))}
                </select>
                <input
                  className={inputClass()}
                  placeholder="Description (optional)"
                  aria-label={`Charge description ${i + 1}`}
                  {...register(`charges.${i}.label`)}
                />
                <div>
                  <input
                    inputMode="decimal"
                    className={inputClass(!!e.amount)}
                    placeholder="৳"
                    aria-label={`Charge amount ${i + 1}`}
                    {...register(`charges.${i}.amount`)}
                  />
                  {e.amount && <p className="mt-1 text-xs text-danger">{e.amount.message}</p>}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove charge ${i + 1}`}
                  onClick={() => charges.remove(i)}
                  icon={<Trash2 className="h-4 w-4" />}
                />
              </div>
            );
          })}
        </div>
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
          <h2 className="font-semibold text-slate-900">Total</h2>
          <p className="flex justify-between text-slate-600">
            Items <span>{formatMoney(totals.subtotal.toFixed(2))}</span>
          </p>
          <p className="flex justify-between text-slate-600">
            Extra charges <span>{formatMoney(totals.extra.toFixed(2))}</span>
          </p>
          <p className="flex justify-between border-t border-slate-100 pt-2 text-base font-bold text-slate-900">
            Total <span>{formatMoney(totals.total.toFixed(2))}</span>
          </p>
          <p className="pt-2 text-xs text-slate-400">
            Landed cost per item and price checks are shown after saving.
          </p>
        </div>
      </section>
    </form>
  );
};
