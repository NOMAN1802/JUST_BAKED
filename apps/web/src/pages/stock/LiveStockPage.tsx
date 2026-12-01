import { Search } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { LiveStockRow } from '@jb/contracts';
import {
  DataTable,
  PageHeader,
  Pagination,
  SelectField,
  StatCard,
  formatMoney,
  inputClass,
  type Column,
} from '@jb/ui';
import { useDebounced } from '@/hooks/useDebounced';
import { fmtQty, fmtRate } from '@/lib/num';
import { useListMasterQuery } from '@/services/masterApi';
import { useLiveStockQuery } from '@/services/stockApi';
import { MaterialStockDrawer } from './MaterialStockDrawer';

const AlertPill = ({ alert }: { alert: LiveStockRow['alert'] }) =>
  alert ? (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${alert === 'out' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}`}
    >
      {alert === 'out' ? 'Out of stock' : 'Low'}
    </span>
  ) : null;

/** FR-STK-02: live stock for every material. Nobody types stock; it comes from purchases and use. */
export const LiveStockPage = () => {
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [alert, setAlert] = useState<'' | 'low' | 'out' | 'any'>('');
  const debounced = useDebounced(search);
  const { data, isFetching } = useLiveStockQuery({
    page,
    limit: 50,
    search: debounced || undefined,
    categoryId: categoryId || undefined,
    alert: alert || undefined,
  });
  const { data: categories } = useListMasterQuery({
    resource: 'material-categories',
    params: { all: 'true' },
  });
  const openId = params.get('material');
  const open = data?.data.find((r) => r.material.id === openId);

  const columns: Column<LiveStockRow>[] = [
    {
      key: 'code',
      header: 'Code',
      render: (r) => <span className="font-mono text-xs font-semibold">{r.material.code}</span>,
    },
    {
      key: 'name',
      header: 'Material',
      render: (r) => (
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-900">{r.material.name}</span>
          <AlertPill alert={r.alert} />
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      className: 'hidden md:table-cell',
      render: (r) => r.material.category,
    },
    {
      key: 'qty',
      header: 'In stock',
      className: 'text-right',
      render: (r) => <span className="font-semibold">{fmtQty(r.qty, r.material.baseUnit)}</span>,
    },
    {
      key: 'limit',
      header: 'Low at',
      className: 'hidden lg:table-cell text-right text-slate-500',
      render: (r) => fmtQty(r.material.lowStockLimit, r.material.baseUnit),
    },
    {
      key: 'avg',
      header: 'Average cost',
      className: 'hidden md:table-cell text-right',
      render: (r) => (r.avgCost ? fmtRate(r.avgCost, r.material.baseUnit) : '—'),
    },
    { key: 'value', header: 'Value', className: 'text-right', render: (r) => formatMoney(r.value) },
    {
      key: 'lots',
      header: 'Price tags',
      className: 'hidden lg:table-cell text-right',
      render: (r) => r.openLots,
    },
  ];

  return (
    <>
      <PageHeader
        title="Live stock"
        description="Quantity, value and price tags for every material, updated by approved purchases, use and adjustments."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Stock value"
          value={formatMoney(data?.totalValue ?? 0)}
          subtitle="All materials, at their price tags"
        />
        <StatCard label="Materials" value={data?.meta.total ?? '—'} />
        <StatCard
          label="Low or out of stock"
          value={data ? data.data.filter((r) => r.alert).length : '—'}
          accent="bg-rose-50 text-danger"
          subtitle="On this page"
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="absolute top-3 left-3 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search code or name"
            className={`${inputClass()} pl-9`}
            aria-label="Search materials"
          />
        </div>
        <div className="w-48">
          <SelectField
            aria-label="Category"
            placeholder="All categories"
            options={(categories?.data ?? []).map((c) => ({ value: c.id, label: String(c.name) }))}
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="w-44">
          <SelectField
            aria-label="Warnings"
            placeholder="All materials"
            options={[
              { value: 'any', label: 'Low or out' },
              { value: 'low', label: 'Low only' },
              { value: 'out', label: 'Out of stock' },
            ]}
            value={alert}
            onChange={(e) => {
              setAlert(e.target.value as typeof alert);
              setPage(1);
            }}
          />
        </div>
      </div>
      <div className="space-y-3">
        <DataTable
          columns={columns}
          rows={data?.data}
          rowKey={(r) => r.material.id}
          loading={isFetching && !data}
          onRowClick={(r) => setParams({ material: r.material.id })}
          emptyText="No materials match"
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
      {open && <MaterialStockDrawer row={open} onClose={() => setParams({})} />}
    </>
  );
};
