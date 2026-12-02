import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LEFTOVER_EFFECTS, type LeftoverDto, type LeftoverEffect } from '@jb/contracts';
import {
  Button,
  DataTable,
  PageHeader,
  Pagination,
  SelectField,
  StatCard,
  StatusBadge,
  TextField,
  formatDate,
  formatMoney,
  type Column,
} from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { fmtQty } from '@/lib/num';
import { useLeftoverSummaryQuery, useListLeftoversQuery } from '@/services/oilApi';
import { EFFECT_LABEL, EFFECT_TONE } from './leftoverText';

const todayDhaka = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
const monthStart = () => `${todayDhaka().slice(0, 8)}01`;

/** FR-LFT: day-end leftovers, with the cost of waste and staff meals (BR-11, AT-11). */
export const LeftoversPage = () => {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const [page, setPage] = useState(1);
  const [effect, setEffect] = useState<'' | LeftoverEffect>('');
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(todayDhaka());
  const { data, isFetching } = useListLeftoversQuery({
    page,
    limit: 25,
    effect: effect || undefined,
    from,
    to,
  });
  const { data: summary } = useLeftoverSummaryQuery({ from, to });
  const cost = (e: LeftoverEffect) => summary?.rows.find((r) => r.effect === e)?.cost ?? '0';

  const columns: Column<LeftoverDto>[] = [
    {
      key: 'number',
      header: 'Number',
      render: (l) => (
        <span className="font-mono text-xs font-semibold whitespace-nowrap">{l.number}</span>
      ),
    },
    { key: 'date', header: 'Date', render: (l) => formatDate(l.date) },
    {
      key: 'item',
      header: 'Food item',
      render: (l) => <span className="font-semibold text-slate-900">{l.foodItem.name}</span>,
    },
    {
      key: 'qty',
      header: 'Quantity',
      className: 'text-right',
      render: (l) => fmtQty(l.qty, l.foodItem.unit),
    },
    {
      key: 'action',
      header: 'What happened',
      render: (l) => (
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${EFFECT_TONE[l.action.effect]}`}
        >
          {l.action.name}
          {l.convertTo && ` → ${l.convertTo.item.name}`}
        </span>
      ),
    },
    { key: 'cost', header: 'Cost', className: 'text-right', render: (l) => formatMoney(l.cost) },
    { key: 'status', header: 'Status', render: (l) => <StatusBadge status={l.status} /> },
  ];

  return (
    <>
      <PageHeader
        title="Leftovers"
        description="What was left at the end of the day and what happened to it. Waste and staff meals are costed separately, not as sales cost."
        actions={
          can('leftovers:create') && (
            <Button
              size="lg"
              icon={<Plus className="h-5 w-5" />}
              onClick={() => navigate('/leftovers/new')}
            >
              Record leftover
            </Button>
          )
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(['waste', 'staff_meal', 'convert_to_item', 'keep_in_stock'] as const).map((e) => (
          <StatCard
            key={e}
            label={EFFECT_LABEL[e]}
            value={formatMoney(cost(e))}
            subtitle={`${formatDate(from)} – ${formatDate(to)}`}
          />
        ))}
      </div>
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
            max={todayDhaka()}
            onChange={(e) => e.target.value && setTo(e.target.value)}
          />
        </div>
        <div className="w-52">
          <SelectField
            aria-label="What happened"
            placeholder="All actions"
            options={LEFTOVER_EFFECTS.map((e) => ({ value: e, label: EFFECT_LABEL[e] }))}
            value={effect}
            onChange={(e) => {
              setEffect(e.target.value as LeftoverEffect);
              setPage(1);
            }}
          />
        </div>
      </div>
      <div className="space-y-3">
        <DataTable
          columns={columns}
          rows={data?.data}
          rowKey={(l) => l.id}
          loading={isFetching && !data}
          onRowClick={(l) => navigate(`/leftovers/${l.id}`)}
          emptyText="No leftovers in this period"
        />
        {data && (
          <Pagination
            page={data.meta.page}
            totalPages={data.meta.totalPages}
            total={data.meta.total}
            onPageChange={setPage}
          />
        )}
      </div>
    </>
  );
};
