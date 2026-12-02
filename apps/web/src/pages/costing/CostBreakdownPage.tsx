import { Download } from 'lucide-react';
import { useState } from 'react';
import { COST_GROUPS, type CostBreakdownRow, type CostGroup } from '@jb/contracts';
import { Button, PageHeader, SelectField, TextField, formatMoney } from '@jb/ui';
import { downloadCsv } from '@/lib/download';
import { D, fmtQty, fmtRate } from '@/lib/num';
import { useCostBreakdownQuery } from '@/services/costingApi';
import { CostingTabs } from './CostingTabs';
import { monthStart, todayDhaka } from './dates';

const GROUP_LABEL: Record<CostGroup, string> = {
  item: 'Food item',
  section: 'Section',
  kitchen: 'Kitchen',
  day: 'Day',
  month: 'Month',
};

type Money = Exclude<
  keyof CostBreakdownRow,
  | 'key'
  | 'label'
  | 'unit'
  | 'productions'
  | 'provisional'
  | 'output'
  | 'unitCost'
  | 'sales'
  | 'cogs'
  | 'margin'
  | 'marginPct'
>;
const COLS: { key: Money; label: string; hint?: string }[] = [
  { key: 'purchasePrice', label: 'Purchase price', hint: 'Price paid for the raw materials used' },
  {
    key: 'purchaseCharges',
    label: 'Purchase charges',
    hint: 'Transport and other charges on those purchases',
  },
  { key: 'materialCost', label: 'Materials', hint: 'Price + charges, oldest price tag first' },
  { key: 'preparedItemCost', label: 'Prepared items' },
  { key: 'oilCost', label: 'Oil share' },
  { key: 'extraCost', label: 'Extra costs', hint: 'Per batch, percent and spread monthly amounts' },
  { key: 'totalCost', label: 'Total cost' },
];

/** FR-CST-04 / PRD Part D: from the price paid in the market to the piece that leaves the kitchen. */
export const CostBreakdownPage = () => {
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(todayDhaka());
  const [groupBy, setGroupBy] = useState<CostGroup>('item');
  const { data, isFetching } = useCostBreakdownQuery({ from, to, groupBy });
  const anyEstimate = data && D(data.totals.monthlyEstimate).gt(0);

  const exportCsv = () =>
    data &&
    downloadCsv(`cost-breakdown-${from}-${to}.csv`, [
      [
        GROUP_LABEL[groupBy],
        'Productions',
        'Output',
        ...COLS.map((c) => c.label),
        'Monthly (spread)',
        'Monthly (estimate)',
        'Unit cost',
        'Waste',
        'Staff meal',
      ],
      ...data.rows.map((r) => [
        r.label,
        String(r.productions),
        r.output ?? '',
        ...COLS.map((c) => r[c.key]),
        r.monthlyCost,
        r.monthlyEstimate,
        r.unitCost ?? '',
        r.wasteCost,
        r.staffMealCost,
        r.sales ?? '',
        r.cogs ?? '',
        r.margin ?? '',
      ]),
    ]);

  return (
    <>
      <PageHeader
        title="Costing"
        description="What each item really costs, step by step: price paid, purchase charges, production, output, and waste. Sales and margin come from imported sales (cost of goods sold is the finished stock sold, oldest first)."
        actions={
          <>
            <CostingTabs />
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
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <TextField
            label="From"
            type="date"
            value={from}
            max={to}
            onChange={(e) => e.target.value && setFrom(e.target.value)}
          />
        </div>
        <div className="w-44">
          <TextField
            label="To"
            type="date"
            value={to}
            min={from}
            onChange={(e) => e.target.value && setTo(e.target.value)}
          />
        </div>
        <div className="w-44">
          <SelectField
            label="Group by"
            options={COST_GROUPS.map((g) => ({ value: g, label: GROUP_LABEL[g] }))}
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value as CostGroup)}
          />
        </div>
      </div>
      {data && data.totals.provisional > 0 && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          {data.totals.provisional} production{data.totals.provisional === 1 ? ' is' : 's are'}{' '}
          still provisional: the oil share is added when the oil batch closes.
        </p>
      )}
      <div className="relative overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-100 text-sm">
          <thead className="bg-slate-50 text-left text-[11px] font-bold tracking-wider text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3">{GROUP_LABEL[groupBy]}</th>
              {groupBy === 'item' && <th className="px-3 py-3 text-right">Output</th>}
              {COLS.map((c) => (
                <th
                  key={c.key}
                  className={`px-3 py-3 text-right ${c.key === 'totalCost' ? 'bg-slate-100/60' : ''}`}
                  title={c.hint}
                >
                  {c.label}
                </th>
              ))}
              {groupBy === 'item' && <th className="px-3 py-3 text-right">Unit cost</th>}
              <th className="px-3 py-3 text-right">Waste</th>
              <th className="px-3 py-3 text-right">Staff meal</th>
              {anyEstimate && (
                <th
                  className="px-3 py-3 text-right"
                  title="Not yet spread: estimated at last month's rate"
                >
                  Monthly (est.)
                </th>
              )}
              <th className="px-3 py-3 text-right" title="Net sales from imported sales">
                Sales
              </th>
              <th className="px-3 py-3 text-right" title="Sales minus cost of goods sold (BR-10)">
                Margin
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isFetching && !data && (
              <tr>
                <td colSpan={15} className="px-4 py-10 text-center text-slate-400">
                  Loading…
                </td>
              </tr>
            )}
            {data && data.rows.length === 0 && (
              <tr>
                <td colSpan={15} className="px-4 py-10 text-center text-slate-400">
                  No approved production in this period
                </td>
              </tr>
            )}
            {data?.rows.map((r) => (
              <tr key={r.key}>
                <td className="px-4 py-2.5">
                  <span className="font-semibold text-slate-900">{r.label}</span>
                  <span className="block text-xs text-slate-400">
                    {r.productions} production{r.productions === 1 ? '' : 's'}
                    {r.provisional > 0 && ` · ${r.provisional} provisional`}
                  </span>
                </td>
                {groupBy === 'item' && (
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    {fmtQty(r.output ?? '0', r.unit ?? undefined)}
                  </td>
                )}
                {COLS.map((c) => (
                  <td
                    key={c.key}
                    className={`px-3 py-2.5 text-right whitespace-nowrap ${c.key === 'totalCost' ? 'font-semibold text-slate-900' : D(r[c.key]).isZero() ? 'text-slate-300' : 'text-slate-700'}`}
                  >
                    {formatMoney(r[c.key])}
                    {c.key === 'extraCost' && D(r.monthlyCost).gt(0) && (
                      <span className="block text-xs text-slate-400">
                        incl. {formatMoney(r.monthlyCost)} monthly
                      </span>
                    )}
                  </td>
                ))}
                {groupBy === 'item' && (
                  <td className="px-3 py-2.5 text-right font-bold whitespace-nowrap text-brand-dark">
                    {r.unitCost ? fmtRate(r.unitCost, r.unit ?? '') : '—'}
                  </td>
                )}
                <td className="px-3 py-2.5 text-right whitespace-nowrap text-rose-700">
                  {D(r.wasteCost).isZero() ? '—' : formatMoney(r.wasteCost)}
                </td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {D(r.staffMealCost).isZero() ? '—' : formatMoney(r.staffMealCost)}
                </td>
                {anyEstimate && (
                  <td className="px-3 py-2.5 text-right whitespace-nowrap text-amber-700">
                    {D(r.monthlyEstimate).isZero() ? '—' : formatMoney(r.monthlyEstimate)}
                  </td>
                )}
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {r.sales ? formatMoney(r.sales) : '—'}
                </td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {r.margin ? (
                    <span
                      className={
                        D(r.margin).lt(0)
                          ? 'font-semibold text-rose-700'
                          : 'font-semibold text-emerald-700'
                      }
                    >
                      {formatMoney(r.margin)}
                      {r.marginPct && (
                        <span className="block text-xs font-normal">{r.marginPct}%</span>
                      )}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          {data && data.rows.length > 0 && (
            <tfoot className="bg-slate-50 font-semibold text-slate-900">
              <tr>
                <td className="px-4 py-2.5">Total</td>
                {groupBy === 'item' && <td />}
                {COLS.map((c) => (
                  <td key={c.key} className="px-3 py-2.5 text-right whitespace-nowrap">
                    {formatMoney(data.totals[c.key])}
                  </td>
                ))}
                {groupBy === 'item' && <td />}
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {formatMoney(data.totals.wasteCost)}
                </td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {formatMoney(data.totals.staffMealCost)}
                </td>
                {anyEstimate && (
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    {formatMoney(data.totals.monthlyEstimate)}
                  </td>
                )}
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {data.totals.sales ? formatMoney(data.totals.sales) : '—'}
                </td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {data.totals.margin
                    ? `${formatMoney(data.totals.margin)}${data.totals.marginPct ? ` (${data.totals.marginPct}%)` : ''}`
                    : '—'}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {anyEstimate && (
        <p className="text-xs text-slate-500">
          “Monthly (est.)” is the expected share of monthly costs (rent, electricity…) for months
          not spread yet, at last month’s rate. It is not in the total until month end.
        </p>
      )}
    </>
  );
};
