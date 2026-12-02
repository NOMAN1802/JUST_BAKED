import { Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ProductionSummaryDto } from '@jb/contracts';
import {
  Button,
  DataTable,
  PageHeader,
  Pagination,
  SelectField,
  StatusBadge,
  formatDate,
  formatMoney,
  inputClass,
  type Column,
} from '@jb/ui';
import { useDebounced } from '@/hooks/useDebounced';
import { usePermissions } from '@/hooks/usePermissions';
import { D, fmtQty, fmtRate } from '@/lib/num';
import { useListProductionsQuery } from '@/services/productionApi';

type Status = '' | 'draft' | 'submitted' | 'approved' | 'rejected' | 'reversed';

/** FR-PRD: productions, newest first. Kitchen staff see their own kitchen only (FR-USR-04). */
export const ProductionPage = () => {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<Status>('');
  const debounced = useDebounced(search);
  const { data, isFetching } = useListProductionsQuery({
    page,
    limit: 25,
    search: debounced || undefined,
    status: status || undefined,
  });

  const columns: Column<ProductionSummaryDto>[] = [
    {
      key: 'number',
      header: 'Number',
      render: (p) => (
        <span className="font-mono text-xs font-semibold whitespace-nowrap">{p.number}</span>
      ),
    },
    { key: 'date', header: 'Date', render: (p) => formatDate(p.date) },
    {
      key: 'item',
      header: 'Food item',
      render: (p) => <span className="font-semibold text-slate-900">{p.foodItem.name}</span>,
    },
    {
      key: 'batches',
      header: 'Batches',
      className: 'text-right',
      render: (p) => fmtQty(p.batches),
    },
    {
      key: 'output',
      header: 'Output',
      className: 'text-right',
      render: (p) => (
        <span className="whitespace-nowrap">
          {p.actualOutput ? fmtQty(p.actualOutput, p.foodItem.unit) : '—'}
          <span className="block text-xs text-slate-400">plan {fmtQty(p.plannedOutput)}</span>
        </span>
      ),
    },
    {
      key: 'yield',
      header: 'Yield',
      className: 'text-right',
      render: (p) =>
        p.yieldPct ? (
          <span className={D(p.yieldPct).lt(95) ? 'font-semibold text-amber-600' : ''}>
            {p.yieldPct}%
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'cost',
      header: 'Cost',
      className: 'text-right hidden md:table-cell',
      render: (p) =>
        p.totalCost ? (
          <span className="whitespace-nowrap">
            {formatMoney(p.totalCost)}
            <span className="block text-xs text-slate-400">
              {fmtRate(p.unitCost ?? '0', p.foodItem.unit)}
              {p.costStatus === 'provisional' && ' · provisional'}
            </span>
          </span>
        ) : (
          '—'
        ),
    },
    { key: 'status', header: 'Status', render: (p) => <StatusBadge status={p.status} /> },
    {
      key: 'by',
      header: 'Entered by',
      className: 'hidden lg:table-cell',
      render: (p) => (
        <span>
          {p.createdBy.name}
          <span className="block text-xs text-slate-400">{p.kitchen.name}</span>
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Production"
        description="What the kitchen made. Ingredients leave stock and the food enters finished stock only after the Manager approves."
        actions={
          can('production:create') && (
            <Button
              size="lg"
              icon={<Plus className="h-5 w-5" />}
              onClick={() => navigate('/production/new')}
            >
              New production
            </Button>
          )
        }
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
            placeholder="Search number or food item"
            className={`${inputClass()} pl-9`}
            aria-label="Search production"
          />
        </div>
        <div className="w-40">
          <SelectField
            aria-label="Status"
            placeholder="Any status"
            options={['draft', 'submitted', 'approved', 'rejected', 'reversed'].map((s) => ({
              value: s,
              label: s[0]!.toUpperCase() + s.slice(1),
            }))}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as Status);
              setPage(1);
            }}
          />
        </div>
      </div>
      <div className="space-y-3">
        <DataTable
          columns={columns}
          rows={data?.data}
          rowKey={(p) => p.id}
          loading={isFetching && !data}
          onRowClick={(p) => navigate(`/production/${p.id}`)}
          emptyText="No production yet"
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
