import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { VarianceRow } from '@jb/contracts';
import {
  DataTable,
  PageHeader,
  StatusBadge,
  TextField,
  formatDate,
  formatMoney,
  type Column,
} from '@jb/ui';
import { D, fmtQty } from '@/lib/num';
import { useCostVarianceQuery } from '@/services/costingApi';
import { CostingTabs } from './CostingTabs';
import { monthStart, todayDhaka } from './dates';

const signed = (v: string) => (D(v).gt(0) ? `+${v}` : v);

/** FR-CST-05: actual cost vs recipe estimate, and actual vs expected output, per production. */
export const VariancePage = () => {
  const navigate = useNavigate();
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(todayDhaka());
  const { data, isFetching } = useCostVarianceQuery({ from, to });

  const columns: Column<VarianceRow>[] = [
    {
      key: 'p',
      header: 'Production',
      render: (r) => (
        <span>
          <span className="font-mono text-xs font-semibold whitespace-nowrap">
            {r.production.number}
          </span>
          <span className="block text-xs text-slate-400">{formatDate(r.production.date)}</span>
        </span>
      ),
    },
    {
      key: 'item',
      header: 'Food item',
      render: (r) => <span className="font-semibold text-slate-900">{r.foodItem.name}</span>,
    },
    {
      key: 'est',
      header: 'Recipe estimate',
      className: 'text-right',
      render: (r) => (r.estimatedCost ? formatMoney(r.estimatedCost) : '—'),
    },
    {
      key: 'actual',
      header: 'Actual cost',
      className: 'text-right',
      render: (r) => (
        <span className="whitespace-nowrap">
          {formatMoney(r.totalCost)}
          {r.costStatus === 'provisional' && (
            <span className="block text-xs text-amber-600">provisional</span>
          )}
        </span>
      ),
    },
    {
      key: 'var',
      header: 'Difference',
      className: 'text-right',
      render: (r) =>
        r.costVariance ? (
          <span
            className={`whitespace-nowrap font-semibold ${D(r.costVariance).gt(0) ? 'text-rose-700' : D(r.costVariance).lt(0) ? 'text-emerald-700' : ''}`}
          >
            {D(r.costVariance).gt(0) ? '+' : ''}
            {formatMoney(r.costVariance)}
            {r.costVariancePct && (
              <span className="block text-xs font-normal">{signed(r.costVariancePct)}%</span>
            )}
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'out',
      header: 'Output',
      className: 'text-right',
      render: (r) => (
        <span className="whitespace-nowrap">
          {fmtQty(r.actualOutput, r.foodItem.unit)}
          <span className="block text-xs text-slate-400">plan {fmtQty(r.plannedOutput)}</span>
        </span>
      ),
    },
    {
      key: 'yield',
      header: 'Yield',
      className: 'text-right',
      render: (r) =>
        r.yieldPct ? (
          <span className={D(r.yieldPct).lt(95) ? 'font-semibold text-amber-600' : ''}>
            {r.yieldPct}%
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'status',
      header: 'Cost',
      render: (r) => (r.costStatus ? <StatusBadge status={r.costStatus} /> : null),
    },
  ];

  return (
    <>
      <PageHeader
        title="Costing"
        description="Each production against its recipe: what it cost compared with the recipe estimate at approval, and what came out compared with the plan. Biggest gaps first."
        actions={<CostingTabs />}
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
      </div>
      <DataTable
        columns={columns}
        rows={data}
        rowKey={(r) => r.production.id}
        loading={isFetching && !data}
        onRowClick={(r) => navigate(`/production/${r.production.id}`)}
        emptyText="No approved production in this period"
      />
    </>
  );
};
