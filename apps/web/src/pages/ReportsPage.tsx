import { FileSpreadsheet, FileText } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  COST_GROUPS,
  type CostGroup,
  type ReportCategory,
  type ReportResultDto,
} from '@jb/contracts';
import { Button, PageHeader, SelectField, TextField, cn, formatMoney } from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage } from '@/lib/apiError';
import { downloadFile } from '@/lib/download';
import { fmtQty } from '@/lib/num';
import { useListMasterQuery } from '@/services/masterApi';
import { useReportListQuery, useReportQuery } from '@/services/reportsApi';

const CATEGORY: Record<ReportCategory, string> = {
  purchase: 'Purchases',
  stock: 'Stock',
  production: 'Production and food',
  costing: 'Costing',
  sales: 'Sales and margin',
};
const todayDhaka = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());

const cell = (v: string | number | null, kind?: string) => {
  if (v === null || v === '') return '';
  if (kind === 'money') return formatMoney(v);
  if (kind === 'rate')
    return `৳${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  if (kind === 'qty') return fmtQty(String(v));
  if (kind === 'pct') return `${v}%`;
  return String(v);
};
const numeric = (kind?: string) =>
  kind === 'money' || kind === 'rate' || kind === 'qty' || kind === 'pct' || kind === 'int';

const Table = ({ r }: { r: ReportResultDto }) => (
  <div className="relative max-h-[65vh] overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
    <table className="min-w-full divide-y divide-slate-100 text-sm">
      <thead className="sticky top-0 bg-slate-50 text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
        <tr>
          {r.columns.map((c) => (
            <th
              key={c.key}
              className={cn('px-3 py-2.5 whitespace-nowrap', numeric(c.kind) && 'text-right')}
            >
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {r.rows.length === 0 && (
          <tr>
            <td colSpan={r.columns.length} className="px-4 py-10 text-center text-slate-400">
              No data for these filters
            </td>
          </tr>
        )}
        {r.rows.map((row, i) => (
          <tr key={i}>
            {r.columns.map((c) => (
              <td
                key={c.key}
                className={cn(
                  'px-3 py-2',
                  numeric(c.kind) ? 'text-right whitespace-nowrap' : 'text-slate-800',
                )}
              >
                {cell(row[c.key] ?? null, c.kind)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      {r.totals && r.rows.length > 0 && (
        <tfoot className="sticky bottom-0 bg-slate-50 font-semibold text-slate-900">
          <tr>
            {r.columns.map((c) => (
              <td
                key={c.key}
                className={cn('px-3 py-2.5 whitespace-nowrap', numeric(c.kind) && 'text-right')}
              >
                {cell(r.totals![c.key] ?? null, c.kind)}
              </td>
            ))}
          </tr>
        </tfoot>
      )}
    </table>
  </div>
);

/** FR-RPT-01..08: every report the user may see, with filters and Excel / PDF export. */
export const ReportsPage = () => {
  const { can } = usePermissions();
  const [params, setParams] = useSearchParams();
  const { data: list } = useReportListQuery();
  const key = params.get('report') ?? list?.[0]?.key ?? '';
  const def = list?.find((r) => r.key === key);
  const [from, setFrom] = useState(`${todayDhaka().slice(0, 8)}01`);
  const [to, setTo] = useState(todayDhaka());
  const [branchId, setBranch] = useState('');
  const [kitchenId, setKitchen] = useState('');
  const [sectionId, setSection] = useState('');
  const [groupBy, setGroupBy] = useState<CostGroup>('item');
  const [downloading, setDownloading] = useState<'xlsx' | 'pdf' | null>(null);
  const query = {
    from,
    to,
    ...(branchId ? { branchId } : {}),
    ...(kitchenId ? { kitchenId } : {}),
    ...(sectionId ? { sectionId } : {}),
    ...(def?.grouped ? { groupBy } : {}),
  };
  const { data: report, isFetching, error } = useReportQuery({ key, ...query }, { skip: !key });
  const branches =
    useListMasterQuery(
      { resource: 'branches', params: { all: 'true' } },
      { skip: !can('settings:view') },
    ).data?.data ?? [];
  const kitchens =
    useListMasterQuery(
      { resource: 'kitchens', params: { all: 'true' } },
      { skip: !can('settings:view') },
    ).data?.data ?? [];
  const sections =
    useListMasterQuery(
      { resource: 'sections', params: { all: 'true' } },
      { skip: !can('masterData:view') },
    ).data?.data ?? [];

  const download = async (format: 'xlsx' | 'pdf') => {
    setDownloading(format);
    try {
      const qs = new URLSearchParams({ ...query, format } as Record<string, string>).toString();
      await downloadFile(`/reports/${key}/export?${qs}`, `${key}-${from}-${to}.${format}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDownloading(null);
    }
  };

  const groups = (Object.keys(CATEGORY) as ReportCategory[])
    .map((c) => ({ c, items: (list ?? []).filter((r) => r.category === c) }))
    .filter((g) => g.items.length);

  return (
    <>
      <PageHeader
        title="Reports"
        description="Pick a report, set the filters, then read it here or download it as Excel or PDF."
      />
      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <nav className="space-y-4" aria-label="Reports">
          {groups.map((g) => (
            <div key={g.c}>
              <p className="mb-1 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                {CATEGORY[g.c]}
              </p>
              <ul className="space-y-0.5">
                {g.items.map((r) => (
                  <li key={r.key}>
                    <button
                      type="button"
                      onClick={() => setParams({ report: r.key })}
                      className={cn(
                        'w-full rounded-lg px-3 py-2 text-left text-sm',
                        r.key === key
                          ? 'bg-brand-light font-semibold text-brand-dark'
                          : 'text-slate-700 hover:bg-slate-100',
                      )}
                    >
                      {r.title}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="min-w-0 space-y-4">
          {def && (
            <>
              <div>
                <h2 className="text-lg font-bold text-slate-900">{def.title}</h2>
                <p className="text-sm text-slate-500">{def.description}</p>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                {!def.dateless && (
                  <>
                    <div className="w-40">
                      <TextField
                        label="From"
                        type="date"
                        value={from}
                        max={to}
                        onChange={(e) => e.target.value && setFrom(e.target.value)}
                      />
                    </div>
                    <div className="w-40">
                      <TextField
                        label="To"
                        type="date"
                        value={to}
                        min={from}
                        onChange={(e) => e.target.value && setTo(e.target.value)}
                      />
                    </div>
                  </>
                )}
                {branches.length > 1 && (
                  <div className="w-40">
                    <SelectField
                      label="Branch"
                      placeholder="All"
                      options={branches.map((b) => ({ value: b.id, label: String(b.name) }))}
                      value={branchId}
                      onChange={(e) => setBranch(e.target.value)}
                    />
                  </div>
                )}
                {kitchens.length > 0 && (
                  <div className="w-40">
                    <SelectField
                      label="Kitchen"
                      placeholder="All"
                      options={kitchens.map((k) => ({ value: k.id, label: String(k.name) }))}
                      value={kitchenId}
                      onChange={(e) => setKitchen(e.target.value)}
                    />
                  </div>
                )}
                {sections.length > 0 && (
                  <div className="w-40">
                    <SelectField
                      label="Section"
                      placeholder="All"
                      options={sections.map((s) => ({ value: s.id, label: String(s.name) }))}
                      value={sectionId}
                      onChange={(e) => setSection(e.target.value)}
                    />
                  </div>
                )}
                {def.grouped && (
                  <div className="w-36">
                    <SelectField
                      label="Group by"
                      options={COST_GROUPS.map((g) => ({
                        value: g,
                        label: g[0]!.toUpperCase() + g.slice(1),
                      }))}
                      value={groupBy}
                      onChange={(e) => setGroupBy(e.target.value as CostGroup)}
                    />
                  </div>
                )}
                {can('reports:export') && (
                  <div className="ml-auto flex gap-2">
                    <Button
                      variant="secondary"
                      icon={<FileSpreadsheet className="h-4 w-4" />}
                      loading={downloading === 'xlsx'}
                      onClick={() => void download('xlsx')}
                    >
                      Excel
                    </Button>
                    <Button
                      variant="secondary"
                      icon={<FileText className="h-4 w-4" />}
                      loading={downloading === 'pdf'}
                      onClick={() => void download('pdf')}
                    >
                      PDF
                    </Button>
                  </div>
                )}
              </div>
              {error ? (
                <p className="text-sm text-danger">{errorMessage(error)}</p>
              ) : report ? (
                <>
                  <Table r={report} />
                  <p className="text-xs text-slate-500">
                    {report.rows.length} row{report.rows.length === 1 ? '' : 's'}
                    {isFetching ? ' · updating…' : ''}
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-400">Loading…</p>
              )}
            </>
          )}
          {list && list.length === 0 && (
            <p className="text-sm text-slate-500">You have no reports.</p>
          )}
        </div>
      </div>
    </>
  );
};
