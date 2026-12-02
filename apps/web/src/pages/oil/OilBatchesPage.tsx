import { Clock, Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { OilBatchSummaryDto } from '@jb/contracts';
import {
  Button,
  DataTable,
  PageHeader,
  Pagination,
  SelectField,
  StatusBadge,
  formatDate,
  formatMoney,
  type Column,
} from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { fmtQty } from '@/lib/num';
import { useListOilBatchesQuery } from '@/services/oilApi';

type Status = '' | 'draft' | 'submitted' | 'rejected' | 'open' | 'closing' | 'closed';

/** FR-OIL: frying oil and other reusable ingredients shared by several productions. */
export const OilBatchesPage = () => {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<Status>('');
  const { data, isFetching } = useListOilBatchesQuery({
    page,
    limit: 25,
    status: status || undefined,
  });

  const columns: Column<OilBatchSummaryDto>[] = [
    {
      key: 'number',
      header: 'Number',
      render: (b) => (
        <span className="font-mono text-xs font-semibold whitespace-nowrap">{b.number}</span>
      ),
    },
    { key: 'date', header: 'Opened', render: (b) => formatDate(b.date) },
    {
      key: 'oil',
      header: 'Oil',
      render: (b) => <span className="font-semibold text-slate-900">{b.material.name}</span>,
    },
    {
      key: 'qty',
      header: 'Issued',
      className: 'text-right',
      render: (b) => fmtQty(b.issuedQty, b.material.unit),
    },
    {
      key: 'cost',
      header: 'Cost',
      className: 'text-right',
      render: (b) => formatMoney(b.issuedCost),
    },
    { key: 'links', header: 'Productions', className: 'text-right', render: (b) => b.linkCount },
    {
      key: 'net',
      header: 'Shared out',
      className: 'text-right hidden md:table-cell',
      render: (b) => (b.netCost ? formatMoney(b.netCost) : '—'),
    },
    {
      key: 'status',
      header: 'Status',
      render: (b) => (
        <span className="inline-flex items-center gap-2">
          <StatusBadge status={b.status} />
          {b.stale && (
            <span
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600"
              title="Open longer than the reminder setting"
            >
              <Clock className="h-3.5 w-3.5" /> Old
            </span>
          )}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Oil batches"
        description="Oil is issued once and shared by the productions that use it. Closing the batch shares its cost out."
        actions={
          can('oilBatches:create') && (
            <Button
              size="lg"
              icon={<Plus className="h-5 w-5" />}
              onClick={() => navigate('/oil-batches/new')}
            >
              Open oil batch
            </Button>
          )
        }
      />
      <div className="w-44">
        <SelectField
          aria-label="Status"
          placeholder="Any status"
          options={['draft', 'submitted', 'rejected', 'open', 'closing', 'closed'].map((s) => ({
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
      <div className="space-y-3">
        <DataTable
          columns={columns}
          rows={data?.data}
          rowKey={(b) => b.id}
          loading={isFetching && !data}
          onRowClick={(b) => navigate(`/oil-batches/${b.id}`)}
          emptyText="No oil batches yet"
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
