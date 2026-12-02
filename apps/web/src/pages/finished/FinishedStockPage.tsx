import { Search } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { FinishedStockRow } from '@jb/contracts';
import {
  DataTable,
  PageHeader,
  Pagination,
  SelectField,
  formatMoney,
  inputClass,
  type Column,
} from '@jb/ui';
import { useDebounced } from '@/hooks/useDebounced';
import { fmtQty, fmtRate } from '@/lib/num';
import { useFinishedStockQuery } from '@/services/productionApi';
import { FinishedStockDrawer } from './FinishedStockDrawer';
import { FinishedTabs } from './FinishedTabs';

/** FR-FGS-01/03: finished food in stock per item, held as FIFO lots at production cost. */
export const FinishedStockPage = () => {
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [alert, setAlert] = useState<'' | 'low' | 'out' | 'any'>('');
  const debounced = useDebounced(search);
  const { data, isFetching } = useFinishedStockQuery({
    page,
    limit: 50,
    search: debounced || undefined,
    alert: alert || undefined,
  });
  const openId = params.get('item');
  const open = data?.data.find((r) => r.item.id === openId);

  const columns: Column<FinishedStockRow>[] = [
    {
      key: 'item',
      header: 'Food item',
      render: (r) => (
        <span>
          <span className="font-semibold text-slate-900">{r.item.name}</span>
          <span className="ml-2 font-mono text-xs text-slate-400">{r.item.code}</span>
        </span>
      ),
    },
    {
      key: 'section',
      header: 'Section',
      className: 'hidden md:table-cell',
      render: (r) => r.item.section.name,
    },
    {
      key: 'qty',
      header: 'In stock',
      className: 'text-right',
      render: (r) => (
        <span className="whitespace-nowrap">
          <span className="font-semibold text-slate-900">{fmtQty(r.qty, r.item.unit)}</span>
          {r.alert && (
            <span
              className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${r.alert === 'out' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}`}
            >
              {r.alert === 'out' ? 'Out' : 'Low'}
            </span>
          )}
        </span>
      ),
    },
    { key: 'value', header: 'Value', className: 'text-right', render: (r) => formatMoney(r.value) },
    {
      key: 'avg',
      header: 'Average cost',
      className: 'text-right hidden md:table-cell',
      render: (r) => (r.avgCost ? fmtRate(r.avgCost, r.item.unit) : '—'),
    },
    { key: 'lots', header: 'Lots', className: 'text-right', render: (r) => r.openLots },
  ];

  return (
    <>
      <PageHeader
        title="Finished stock"
        description="Food made in the kitchen. It goes up with approved production and down with sales, leftovers and use as an ingredient."
        actions={<FinishedTabs />}
      />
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
            placeholder="Search food item"
            className={`${inputClass()} pl-9`}
            aria-label="Search finished stock"
          />
        </div>
        <div className="w-44">
          <SelectField
            aria-label="Alerts"
            placeholder="All items"
            options={[
              { value: 'any', label: 'Low or out' },
              { value: 'low', label: 'Low only' },
              { value: 'out', label: 'Out only' },
            ]}
            value={alert}
            onChange={(e) => {
              setAlert(e.target.value as typeof alert);
              setPage(1);
            }}
          />
        </div>
        {data && (
          <p className="pb-2.5 text-sm text-slate-600">
            Total value{' '}
            <span className="font-bold text-slate-900">{formatMoney(data.totalValue)}</span>
          </p>
        )}
      </div>
      <div className="space-y-3">
        <DataTable
          columns={columns}
          rows={data?.data}
          rowKey={(r) => r.item.id}
          loading={isFetching && !data}
          onRowClick={(r) => setParams({ item: r.item.id })}
          emptyText="No food items yet"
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
      {open && <FinishedStockDrawer row={open} onClose={() => setParams({})} />}
    </>
  );
};
