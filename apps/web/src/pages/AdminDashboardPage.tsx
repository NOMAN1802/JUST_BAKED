import { AlertTriangle, ClipboardCheck, Droplets, Table2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MaterialDto } from '@jb/contracts';
import {
  PageHeader,
  SelectField,
  Sparkline,
  StatCard,
  TextField,
  formatDate,
  formatMoney,
  inputClass,
  useChartTheme,
} from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { D, fmtQty } from '@/lib/num';
import { useListMasterQuery } from '@/services/masterApi';
import { usePriceHistoryQuery } from '@/services/purchasesApi';
import { useDashboardQuery } from '@/services/reportsApi';

type ChartTheme = ReturnType<typeof useChartTheme>;

/**
 * Chart colours come from the theme (`CHART_THEME` in @jb/ui): categorical slots 1-3 (violet,
 * aqua, orange) in fixed order, validated for light and dark. One axis per chart, a legend for 2+
 * series, and a table view (aqua and orange are under 3:1 on white).
 */
const chartColours = (c: ChartTheme) => ({
  SERIES: { sales: c.series[0], cost: c.series[1], margin: c.series[2] },
  INK: c.ink,
  GRID: c.grid,
  tip: {
    contentStyle: {
      background: c.surface,
      border: `1px solid ${c.grid}`,
      borderRadius: 8,
      fontSize: 12,
    },
    labelStyle: { color: c.ink },
  },
});

const todayDhaka = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
const short = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const taka = (v: number | string) =>
  `৳${Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

const Panel = ({
  title,
  children,
  action,
  className = '',
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) => (
  <section className={`rounded-xl border border-line-soft bg-surface shadow-card ${className}`}>
    <div className="flex min-h-14 items-center justify-between gap-3 border-b border-line-soft px-5 py-3">
      <h2 className="font-semibold text-fg">{title}</h2>
      {action}
    </div>
    <div className="p-5">{children}</div>
  </section>
);

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="py-8 text-center text-sm text-fg-subtle">{children}</p>
);

/** Single-series horizontal bars with the value at the bar end; no legend needed. */
const Bars = ({ data, c }: { data: { label: string; value: string }[]; c: ChartTheme }) => {
  const { SERIES, INK, tip } = chartColours(c);
  return data.length === 0 ? (
    <Empty>Nothing in this period</Empty>
  ) : (
    <ResponsiveContainer width="100%" height={Math.max(120, data.length * 36 + 20)}>
      <BarChart
        data={data.map((d) => ({ ...d, v: Number(d.value) }))}
        layout="vertical"
        margin={{ left: 8, right: 72 }}
      >
        <XAxis type="number" hide />
        <YAxis
          type="category"
          dataKey="label"
          width={110}
          tick={{ fill: INK, fontSize: 12 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          {...tip}
          cursor={{ fill: c.cursor }}
          formatter={(v) => formatMoney(Number(v))}
        />
        <Bar dataKey="v" name="Value" fill={SERIES.sales} radius={[0, 4, 4, 0]} barSize={18}>
          <LabelList
            dataKey="v"
            position="right"
            formatter={(v) => taka(Number(v))}
            style={{ fill: INK, fontSize: 12 }}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
};

const alertClass =
  'flex items-center gap-3 rounded-xl border p-3 text-sm shadow-card transition hover:-translate-y-0.5';
const ALERT_TONE = {
  warn: 'border-amber-200 bg-amber-50 text-amber-800',
  danger: 'border-rose-200 bg-rose-50 text-rose-800',
} as const;

/** FR-DSH-01..04: the Admin dashboard with date, branch, kitchen and section filters. */
export const AdminDashboardPage = () => {
  const { can } = usePermissions();
  const chart = useChartTheme();
  const { SERIES, INK, GRID, tip } = chartColours(chart);
  const [from, setFrom] = useState(`${todayDhaka().slice(0, 8)}01`);
  const [to, setTo] = useState(todayDhaka());
  const [branchId, setBranch] = useState('');
  const [kitchenId, setKitchen] = useState('');
  const [sectionId, setSection] = useState('');
  const [asTable, setAsTable] = useState(false);
  const [materialId, setMaterial] = useState('');
  const { data, isFetching } = useDashboardQuery({
    from,
    to,
    branchId: branchId || undefined,
    kitchenId: kitchenId || undefined,
    sectionId: sectionId || undefined,
  });
  const branches =
    useListMasterQuery({ resource: 'branches', params: { all: 'true' } }).data?.data ?? [];
  const kitchens =
    useListMasterQuery({ resource: 'kitchens', params: { all: 'true' } }).data?.data ?? [];
  const sections =
    useListMasterQuery({ resource: 'sections', params: { all: 'true' } }).data?.data ?? [];
  const materials = (useListMasterQuery({ resource: 'materials', params: { all: 'true' } }).data
    ?.data ?? []) as unknown as MaterialDto[];
  const prices = usePriceHistoryQuery(
    { materialId, from, to },
    { skip: !materialId || !can('purchases:view') },
  );

  const daily = useMemo(
    () =>
      (data?.daily ?? []).map((d) => ({
        ...d,
        label: short(d.date),
        s: Number(d.sales),
        c: Number(d.productionCost),
        m: Number(d.margin),
        w: Number(d.waste),
        sm: Number(d.staffMeal),
      })),
    [data],
  );
  const dots = daily.length < 20 ? { r: 4 } : false;
  const range = daily.length ? `${daily[0]!.label} to ${daily[daily.length - 1]!.label}` : '';
  const spark = (key: 's' | 'c' | 'm' | 'w', name: string, color: string, line = false) =>
    daily.length > 1 ? (
      <Sparkline
        values={daily.map((d) => d[key])}
        color={color}
        variant={line ? 'line' : 'bars'}
        label={`Daily ${name}, ${range}`}
      />
    ) : undefined;
  const card = (k: 'purchase' | 'productionCost' | 'sales' | 'wasteCost') => ({
    value: data ? formatMoney(data.period[k]) : '—',
    subtitle: data ? `Today ${formatMoney(data.today[k])}` : undefined,
  });
  const alerts = data?.alerts;
  const anyAlert =
    alerts &&
    (alerts.stock.length > 0 ||
      alerts.pendingApprovals > 0 ||
      alerts.unmappedSales > 0 ||
      alerts.oldOilBatches.length > 0);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Purchase, production, sales and margin for the chosen period."
      />
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-line-soft bg-surface p-4 shadow-card">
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
            max={todayDhaka()}
            onChange={(e) => e.target.value && setTo(e.target.value)}
          />
        </div>
        {branches.length > 1 && (
          <div className="w-44">
            <SelectField
              label="Branch"
              placeholder="All branches"
              options={branches.map((b) => ({ value: b.id, label: String(b.name) }))}
              value={branchId}
              onChange={(e) => setBranch(e.target.value)}
            />
          </div>
        )}
        <div className="w-44">
          <SelectField
            label="Kitchen"
            placeholder="All kitchens"
            options={kitchens.map((k) => ({ value: k.id, label: String(k.name) }))}
            value={kitchenId}
            onChange={(e) => setKitchen(e.target.value)}
          />
        </div>
        <div className="w-44">
          <SelectField
            label="Section"
            placeholder="All sections"
            options={sections.map((s) => ({ value: s.id, label: String(s.name) }))}
            value={sectionId}
            onChange={(e) => setSection(e.target.value)}
          />
        </div>
        {isFetching && <span className="pb-2.5 text-xs text-fg-subtle">Updating…</span>}
      </div>

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Sales" {...card('sales')} chart={spark('s', 'sales', SERIES.sales)} />
        <StatCard
          label="Production cost"
          {...card('productionCost')}
          chart={spark('c', 'production cost', SERIES.cost, true)}
        />
        <StatCard
          label="Gross margin"
          value={
            data?.period.grossMargin
              ? `${formatMoney(data.period.grossMargin)} · ${data.period.marginPct ?? '—'}%`
              : '—'
          }
          subtitle={
            data?.today.grossMargin
              ? `Today ${formatMoney(data.today.grossMargin)} · ${data.today.marginPct ?? '—'}%`
              : 'Sales minus cost of goods sold'
          }
          chart={spark('m', 'margin', SERIES.margin)}
        />
        <StatCard label="Purchase" {...card('purchase')} />
        <StatCard
          label="Stock value"
          value={
            data
              ? formatMoney(D(data.stockValue.materials).plus(data.stockValue.finished).toFixed(2))
              : '—'
          }
          subtitle={
            data
              ? `Materials ${formatMoney(data.stockValue.materials)} · food ${formatMoney(data.stockValue.finished)}`
              : undefined
          }
        />
        <StatCard
          label="Waste cost"
          {...card('wasteCost')}
          chart={spark('w', 'waste', INK, true)}
        />
      </div>

      {anyAlert && (
        <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {alerts.pendingApprovals > 0 && (
            <Link to="/approvals" className={`${alertClass} ${ALERT_TONE.warn} font-semibold`}>
              <ClipboardCheck className="h-4 w-4 shrink-0" /> {alerts.pendingApprovals} waiting
              for approval
            </Link>
          )}
          {alerts.unmappedSales > 0 && (
            <Link to="/sales/mapping" className={`${alertClass} ${ALERT_TONE.warn} font-semibold`}>
              <AlertTriangle className="h-4 w-4 shrink-0" /> {alerts.unmappedSales} sale line
              {alerts.unmappedSales === 1 ? '' : 's'} need item mapping
            </Link>
          )}
          {alerts.oldOilBatches.map((b) => (
            <Link
              key={b.id}
              to={`/oil-batches/${b.id}`}
              className={`${alertClass} ${ALERT_TONE.warn}`}
            >
              <Droplets className="h-4 w-4 shrink-0" /> {b.number} ({b.material}) open since{' '}
              {formatDate(b.date)}
            </Link>
          ))}
          {alerts.stock.map((a) => (
            <Link
              key={a.id}
              to={
                a.objectType === 'food_item'
                  ? `/finished-stock?item=${a.object.id}`
                  : `/stock/live?material=${a.object.id}`
              }
              className={`${alertClass} justify-between ${a.type === 'out' ? ALERT_TONE.danger : ALERT_TONE.warn}`}
            >
              <span className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {a.object.name}
              </span>
              <span>
                {a.type === 'out' ? 'Out of stock' : `${fmtQty(a.qty, a.object.unit)} left`}
              </span>
            </Link>
          ))}
        </section>
      )}

      <Panel
        title="Sales, production cost and margin"
        action={
          <button
            type="button"
            onClick={() => setAsTable((t) => !t)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-fg-muted hover:text-brand-fg"
          >
            <Table2 className="h-4 w-4" /> {asTable ? 'Show chart' : 'Show table'}
          </button>
        }
      >
        {asTable ? (
          <div className="max-h-80 overflow-y-auto">
            <table className="min-w-full text-sm">
              <thead className="text-left text-[11px] font-bold tracking-wider text-fg-muted uppercase">
                <tr>
                  <th className="py-1">Date</th>
                  <th className="py-1 text-right">Sales</th>
                  <th className="py-1 text-right">Production cost</th>
                  <th className="py-1 text-right">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {data?.daily.map((d) => (
                  <tr key={d.date}>
                    <td className="py-1">{formatDate(d.date)}</td>
                    <td className="py-1 text-right tabular-nums">{formatMoney(d.sales)}</td>
                    <td className="py-1 text-right tabular-nums">
                      {formatMoney(d.productionCost)}
                    </td>
                    <td className="py-1 text-right tabular-nums">{formatMoney(d.margin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={daily} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={SERIES.sales} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={SERIES.sales} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: INK, fontSize: 12 }}
                axisLine={{ stroke: GRID }}
                tickLine={false}
                minTickGap={16}
              />
              <YAxis
                tickFormatter={taka}
                tick={{ fill: INK, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                width={72}
              />
              <Tooltip
                {...tip}
                formatter={(v) => formatMoney(Number(v))}
                labelFormatter={(_l, p) => (p?.[0] ? formatDate(String(p[0].payload.date)) : '')}
              />
              <Legend itemSorter={null} wrapperStyle={{ fontSize: 12, color: INK }} />
              <Area
                type="monotone"
                dataKey="s"
                name="Sales"
                stroke={SERIES.sales}
                strokeWidth={2}
                fill="url(#salesFill)"
                dot={dots}
                activeDot={{ r: 5 }}
              />
              <Line
                type="monotone"
                dataKey="c"
                name="Production cost"
                stroke={SERIES.cost}
                strokeWidth={2}
                dot={dots}
                activeDot={{ r: 5 }}
              />
              <Line
                type="monotone"
                dataKey="m"
                name="Margin"
                stroke={SERIES.margin}
                strokeWidth={2}
                dot={dots}
                activeDot={{ r: 5 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </Panel>

      <div className="grid gap-5 xl:grid-cols-3">
        <Panel title="Purchase by category">
          <Bars data={data?.purchaseByCategory ?? []} c={chart} />
        </Panel>
        <Panel title="Purchase by supplier">
          <Bars data={data?.purchaseBySupplier ?? []} c={chart} />
        </Panel>
        <Panel title="Production cost by section">
          <Bars data={data?.productionBySection ?? []} c={chart} />
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Waste and staff meals">
          {daily.some((d) => d.w > 0 || d.sm > 0) ? (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={daily} margin={{ top: 8, right: 16, left: 0, bottom: 0 }} barGap={2}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: INK, fontSize: 12 }}
                  axisLine={{ stroke: GRID }}
                  tickLine={false}
                  minTickGap={16}
                />
                <YAxis
                  tickFormatter={taka}
                  tick={{ fill: INK, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  width={64}
                />
                <Tooltip
                  {...tip}
                  formatter={(v) => formatMoney(Number(v))}
                  cursor={{ fill: chart.cursor }}
                />
                <Legend itemSorter={null} wrapperStyle={{ fontSize: 12, color: INK }} />
                <Bar
                  dataKey="w"
                  name="Waste"
                  fill={SERIES.sales}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={18}
                />
                <Bar
                  dataKey="sm"
                  name="Staff meal"
                  fill={SERIES.cost}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={18}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <Empty>No waste or staff meals in this period</Empty>
          )}
        </Panel>
        <Panel title="Items by margin">
          {data && data.topItems.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  [data.bottomItems.length ? 'Best' : 'By margin', data.topItems],
                  ['Weakest', data.bottomItems],
                ] as const
              )
                .filter(([, list]) => list.length > 0)
                .map(([label, list]) => (
                  <div key={label}>
                    <p className="mb-2 text-xs font-bold tracking-wider text-fg-muted uppercase">
                      {label}
                    </p>
                    <ol className="divide-y divide-line-soft text-sm">
                      {list.map((i) => (
                        <li key={i.label} className="flex justify-between gap-2 py-1.5">
                          <span className="truncate text-fg-2">{i.label}</span>
                          <span
                            className={`font-semibold whitespace-nowrap tabular-nums ${D(i.margin).lt(0) ? 'text-rose-700' : 'text-fg'}`}
                          >
                            {formatMoney(i.margin)}{' '}
                            <span className="text-xs font-normal text-fg-muted">
                              {i.marginPct ?? '—'}%
                            </span>
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
            </div>
          ) : (
            <Empty>No sales in this period</Empty>
          )}
        </Panel>
      </div>

      {can('purchases:view') && (
        <Panel
          title="Price trend"
          action={
            <div className="w-56 shrink-0">
              <select
                className={`${inputClass()} h-9`}
                aria-label="Material"
                value={materialId}
                onChange={(e) => setMaterial(e.target.value)}
              >
                <option value="">Pick a material</option>
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          }
        >
          {!materialId ? (
            <Empty>Pick a material to see what it cost per purchase</Empty>
          ) : prices.data && prices.data.points.length > 0 ? (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart
                data={prices.data.points.map((p) => ({
                  ...p,
                  label: short(p.date),
                  v: Number(p.landedUnitCost),
                }))}
                margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
              >
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: INK, fontSize: 12 }}
                  axisLine={{ stroke: GRID }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: INK, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                  tickFormatter={(v) => `৳${v}`}
                />
                <Tooltip
                  {...tip}
                  formatter={(v) => `৳${Number(v).toFixed(2)}/${prices.data!.material.baseUnit}`}
                  labelFormatter={(_l, p) =>
                    p?.[0]
                      ? `${formatDate(String(p[0].payload.date))} · ${String(p[0].payload.supplier)}`
                      : ''
                  }
                />
                <Line
                  type="monotone"
                  dataKey="v"
                  name="Landed cost"
                  stroke={SERIES.sales}
                  strokeWidth={2}
                  dot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <Empty>No approved purchases of it in this period</Empty>
          )}
        </Panel>
      )}
    </>
  );
};
