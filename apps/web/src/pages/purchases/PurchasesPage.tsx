import { AlertTriangle, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PurchaseSummaryDto } from '@jb/contracts';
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
import { useListMasterQuery } from '@/services/masterApi';
import { useListPurchasesQuery } from '@/services/purchasesApi';

type Status = '' | 'draft' | 'submitted' | 'approved' | 'rejected' | 'reversed';

/** FR-PUR-01..05: purchases, newest first. */
export const PurchasesPage = () => {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<Status>('');
  const [supplierId, setSupplierId] = useState('');
  const debounced = useDebounced(search);
  const { data, isFetching } = useListPurchasesQuery({
    page,
    limit: 25,
    search: debounced || undefined,
    status: status || undefined,
    supplierId: supplierId || undefined,
  });
  const { data: suppliers } = useListMasterQuery({
    resource: 'suppliers',
    params: { all: 'true' },
  });

  const columns: Column<PurchaseSummaryDto>[] = [
    {
      key: 'number',
      header: 'Number',
      render: (p) => <span className="font-mono text-xs font-semibold">{p.number}</span>,
    },
    { key: 'date', header: 'Date', render: (p) => formatDate(p.date) },
    {
      key: 'supplier',
      header: 'Supplier',
      render: (p) => <span className="font-semibold text-slate-900">{p.supplier.name}</span>,
    },
    {
      key: 'invoice',
      header: 'Invoice',
      className: 'hidden md:table-cell',
      render: (p) => p.invoiceNo ?? '—',
    },
    {
      key: 'items',
      header: 'Items',
      render: (p) => (
        <span className="inline-flex items-center gap-1.5">
          {p.lineCount}
          {p.flaggedLines > 0 && (
            <span
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-amber-600"
              title="Prices that differ from the last price"
            >
              <AlertTriangle className="h-3.5 w-3.5" /> {p.flaggedLines}
            </span>
          )}
        </span>
      ),
    },
    { key: 'total', header: 'Total', className: 'text-right', render: (p) => formatMoney(p.total) },
    { key: 'status', header: 'Status', render: (p) => <StatusBadge status={p.status} /> },
    {
      key: 'by',
      header: 'Entered by',
      className: 'hidden lg:table-cell',
      render: (p) => p.createdBy.name,
    },
  ];

  return (
    <>
      <PageHeader
        title="Purchases"
        description="Every purchase gets its own price tag. Stock is added only after the Manager approves."
        actions={
          can('purchases:create') && (
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => navigate('/purchases/new')}>
              New purchase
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
            placeholder="Search number, invoice or supplier"
            className={`${inputClass()} pl-9`}
            aria-label="Search purchases"
          />
        </div>
        <div className="w-48">
          <SelectField
            aria-label="Supplier"
            placeholder="All suppliers"
            options={(suppliers?.data ?? []).map((s) => ({ value: s.id, label: String(s.name) }))}
            value={supplierId}
            onChange={(e) => {
              setSupplierId(e.target.value);
              setPage(1);
            }}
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
          onRowClick={(p) => navigate(`/purchases/${p.id}`)}
          emptyText="No purchases yet"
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
