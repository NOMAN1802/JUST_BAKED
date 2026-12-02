import { ArrowLeft, FileUp, Upload } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  SALE_FIELDS,
  SALE_FIELD_REQUIRED,
  type ColumnMap,
  type SaleField,
  type SalesPreviewDto,
} from '@jb/contracts';
import {
  Button,
  PageHeader,
  SelectField,
  TextField,
  formatDate,
  formatMoney,
  inputClass,
} from '@jb/ui';
import { errorMessage } from '@/lib/apiError';
import { fmtQty } from '@/lib/num';
import {
  useColumnMappingsQuery,
  useImportSalesMutation,
  usePreviewSalesMutation,
} from '@/services/salesApi';

const STATUS = {
  new: { label: 'New', tone: 'bg-emerald-50 text-emerald-700' },
  needs_mapping: { label: 'Needs mapping', tone: 'bg-amber-50 text-amber-700' },
  duplicate: { label: 'Already imported', tone: 'bg-slate-100 text-slate-500' },
  invalid: { label: 'Error', tone: 'bg-rose-50 text-rose-700' },
} as const;

const toBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(new Error('Could not read the file'));
    r.readAsDataURL(file);
  });

/** FR-SAL-02, SRS 8.2: upload a CSV or Excel sales file, check every row, then import. */
export const SalesImportPage = () => {
  const navigate = useNavigate();
  const [file, setFile] = useState<{ name: string; content: string } | null>(null);
  const [map, setMap] = useState<ColumnMap>({});
  const [saveAs, setSaveAs] = useState('');
  const [preview, setPreview] = useState<SalesPreviewDto | null>(null);
  const { data: saved } = useColumnMappingsQuery();
  const [runPreview, previewState] = usePreviewSalesMutation();
  const [runImport, importState] = useImportSalesMutation();

  const check = async (f = file, m = map) => {
    if (!f) return;
    try {
      setPreview(await runPreview({ fileName: f.name, content: f.content, columnMap: m }).unwrap());
    } catch (e) {
      setPreview(null);
      toast.error(errorMessage(e));
    }
  };

  const pick = async (input: HTMLInputElement) => {
    const f = input.files?.[0];
    if (!f) return;
    if (f.size > 7 * 1024 * 1024) {
      toast.error('The file is larger than 7 MB. Split it and import the parts.');
      return;
    }
    const next = { name: f.name, content: await toBase64(f) };
    setFile(next);
    await check(next);
  };

  const doImport = async () => {
    if (!file) return;
    try {
      const run = await runImport({
        fileName: file.name,
        content: file.content,
        columnMap: map,
        saveMapAs: saveAs || null,
      }).unwrap();
      toast.success(`${run.number}: ${run.imported} imported`);
      navigate(`/sales/runs/${run.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const c = preview?.counts;
  return (
    <div className="space-y-5">
      <Link
        to="/sales/runs"
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> Sales import
      </Link>
      <PageHeader
        title="Import a sales file"
        description="CSV or Excel, one row per sale line, with a header row: sale_date (DD/MM/YYYY), receipt_no, item_code or item_name, quantity and net_amount are needed."
      />
      <section className="flex flex-wrap items-end gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <label className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-brand px-5 font-semibold text-brand hover:bg-brand-light/40">
          <FileUp className="h-5 w-5" />
          {file ? file.name : 'Choose a .csv or .xlsx file'}
          <input
            type="file"
            accept=".csv,.xlsx"
            className="sr-only"
            onChange={(e) => void pick(e.target)}
          />
        </label>
        {saved && saved.length > 0 && (
          <div className="w-56">
            <SelectField
              label="Saved column map"
              placeholder="SRS column names"
              options={saved.map((s) => ({ value: s.id, label: s.name }))}
              onChange={(e) => {
                const m = saved.find((s) => s.id === e.target.value)?.columnMap ?? {};
                setMap(m);
                void check(file, m);
              }}
            />
          </div>
        )}
      </section>

      {preview && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">Columns</h2>
          {preview.missingColumns.length > 0 && (
            <p className="text-sm text-amber-700">
              Match {preview.missingColumns.join(', ')} to a column of the file, then check again.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {SALE_FIELDS.map((f: SaleField) => (
              <label key={f} className="text-sm">
                <span className="mb-1 block font-semibold text-slate-700">
                  {f}
                  {SALE_FIELD_REQUIRED.includes(f) && <span className="text-danger"> *</span>}
                </span>
                <select
                  className={inputClass(preview.missingColumns.some((m) => m.startsWith(f)))}
                  value={map[f] ?? preview.columnMap[f] ?? ''}
                  onChange={(e) => setMap((m) => ({ ...m, [f]: e.target.value || undefined }))}
                >
                  <option value="">— not in file —</option>
                  {preview.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Button
              variant="secondary"
              loading={previewState.isLoading}
              onClick={() => void check()}
            >
              Check again
            </Button>
            <div className="w-64">
              <TextField
                label="Save this column map as"
                placeholder="e.g. Old till export"
                value={saveAs}
                onChange={(e) => setSaveAs(e.target.value)}
              />
            </div>
          </div>
        </section>
      )}

      {c && preview.missingColumns.length === 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-slate-900">{c.total} rows:</span>
            {(Object.keys(STATUS) as (keyof typeof STATUS)[]).map((k) => (
              <span
                key={k}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS[k].tone}`}
              >
                {STATUS[k].label} {c[k]}
              </span>
            ))}
          </div>
          <div className="relative overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2">Row</th>
                  <th className="px-4 py-2">Status</th>
                  <th className="px-4 py-2">Sale</th>
                  <th className="px-4 py-2">Item</th>
                  <th className="px-4 py-2 text-right">Quantity</th>
                  <th className="px-4 py-2 text-right">Net amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.rows.map((r) => (
                  <tr key={r.rowNo}>
                    <td className="px-4 py-2 text-slate-500">{r.rowNo}</td>
                    <td className="px-4 py-2">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${STATUS[r.status].tone}`}
                      >
                        {STATUS[r.status].label}
                      </span>
                      {r.errors.length > 0 && (
                        <span className="mt-1 block text-xs text-rose-700">
                          {r.errors.join('; ')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      {r.saleDate ? formatDate(r.saleDate) : '—'}
                      <span className="block text-xs text-slate-400">{r.receiptNo}</span>
                    </td>
                    <td className="px-4 py-2">
                      {r.foodItem ? r.foodItem.name : (r.itemCode ?? r.itemName ?? '—')}
                      {r.foodItem && r.itemCode && (
                        <span className="block text-xs text-slate-400">{r.itemCode}</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">{r.qty ? fmtQty(r.qty) : '—'}</td>
                    <td className="px-4 py-2 text-right">
                      {r.netAmount ? formatMoney(r.netAmount) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {c.total > preview.rows.length && (
            <p className="text-xs text-slate-500">
              Showing the first {preview.rows.length} rows, errors first.
            </p>
          )}
          <div className="flex items-center justify-end gap-3">
            <p className="text-sm text-slate-600">
              {c.new + c.needs_mapping} line{c.new + c.needs_mapping === 1 ? '' : 's'} will be saved
              {c.needs_mapping ? ` (${c.needs_mapping} wait for mapping)` : ''}
              {c.invalid ? `; ${c.invalid} with errors can be downloaded afterwards` : ''}.
            </p>
            <Button
              icon={<Upload className="h-4 w-4" />}
              loading={importState.isLoading}
              disabled={c.new + c.needs_mapping === 0}
              onClick={() => void doImport()}
            >
              Import
            </Button>
          </div>
        </>
      )}
    </div>
  );
};
