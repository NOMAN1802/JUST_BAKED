import { Download } from 'lucide-react';
import { useState } from 'react';
import type { FinishedDailySheetRow } from '@jb/contracts';
import { Button, PageHeader, TextField, formatDate, formatMoney } from '@jb/ui';
import { downloadCsv } from '@/lib/download';
import { D, fmtQty } from '@/lib/num';
import { useFinishedDailySheetQuery } from '@/services/productionApi';
import { FinishedTabs } from './FinishedTabs';

const todayDhaka = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());

const COLS: { key: keyof Omit<FinishedDailySheetRow, 'item'>; label: string }[] = [
  { key: 'opening', label: 'Opening' },
  { key: 'produced', label: 'Produced' },
  { key: 'sold', label: 'Sold' },
  { key: 'usedAsIngredient', label: 'Used as ingredient' },
  { key: 'converted', label: 'Converted' },
  { key: 'staffMeal', label: 'Staff meal' },
  { key: 'wasted', label: 'Wasted' },
  { key: 'closing', label: 'Closing' },
];

/** FR-FGS-04: opening, produced, sold, converted, staff meal, wasted and closing per item. */
export const FinishedDailySheetPage = () => {
  const [date, setDate] = useState(todayDhaka());
  const [showValue, setShowValue] = useState(false);
  const { data, isFetching } = useFinishedDailySheetQuery(date);
  const rows = (data ?? []).filter((r) => COLS.some((c) => !D(r[c.key].qty).isZero()));
  const totals = COLS.map((c) => (data ?? []).reduce((a, r) => a.plus(r[c.key].value), D(0)));

  const exportCsv = () =>
    downloadCsv(`daily-finished-${date}.csv`, [
      ['Code', 'Item', 'Unit', ...COLS.flatMap((c) => [`${c.label} qty`, `${c.label} value`])],
      ...(data ?? []).map((r) => [
        r.item.code,
        r.item.name,
        r.item.unit,
        ...COLS.flatMap((c) => [r[c.key].qty, r[c.key].value]),
      ]),
    ]);

  return (
    <>
      <PageHeader
        title="Daily finished-food sheet"
        description={`What was made and where it went on ${formatDate(date)}.`}
        actions={
          <>
            <FinishedTabs />
            <Button
              variant="secondary"
              icon={<Download className="h-4 w-4" />}
              onClick={exportCsv}
              disabled={!data}
            >
              Download
            </Button>
          </>
        }
      />
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-44">
          <TextField
            label="Date"
            type="date"
            value={date}
            max={todayDhaka()}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 pb-2.5 text-sm text-slate-600">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand"
            checked={showValue}
            onChange={(e) => setShowValue(e.target.checked)}
          />
          Show value (৳) instead of quantity
        </label>
      </div>
      <div className="relative overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-100 text-sm">
          <thead className="bg-slate-50 text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3">Food item</th>
              {COLS.map((c) => (
                <th
                  key={c.key}
                  className={`px-3 py-3 text-right ${c.key === 'closing' || c.key === 'opening' ? 'bg-slate-100/60' : ''}`}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isFetching && !data && (
              <tr>
                <td colSpan={COLS.length + 1} className="px-4 py-10 text-center text-slate-400">
                  Loading…
                </td>
              </tr>
            )}
            {data && rows.length === 0 && (
              <tr>
                <td colSpan={COLS.length + 1} className="px-4 py-10 text-center text-slate-400">
                  No finished food on this day
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.item.id}>
                <td className="px-4 py-2.5">
                  <span className="font-semibold text-slate-900">{r.item.name}</span>
                  <span className="ml-2 font-mono text-xs text-slate-400">{r.item.code}</span>
                </td>
                {COLS.map((c) => {
                  const v = r[c.key];
                  const zero = D(v.qty).isZero();
                  return (
                    <td
                      key={c.key}
                      className={`px-3 py-2.5 text-right whitespace-nowrap ${zero ? 'text-slate-300' : 'text-slate-700'} ${c.key === 'closing' ? 'font-semibold' : ''}`}
                    >
                      {showValue
                        ? formatMoney(v.value)
                        : fmtQty(v.qty, zero ? undefined : r.item.unit)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          {data && rows.length > 0 && (
            <tfoot className="bg-slate-50 font-semibold text-slate-900">
              <tr>
                <td className="px-4 py-2.5">Total value</td>
                {totals.map((t, i) => (
                  <td key={COLS[i]!.key} className="px-3 py-2.5 text-right whitespace-nowrap">
                    {formatMoney(t.toFixed(2))}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </>
  );
};
