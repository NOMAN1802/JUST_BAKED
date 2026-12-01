import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AdjustmentDto, AdjustmentType } from '@jb/contracts';
import {
  Button,
  DataTable,
  PageHeader,
  Pagination,
  SelectField,
  StatusBadge,
  formatDate,
  type Column,
} from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { useListAdjustmentsQuery } from '@/services/stockApi';
import { ADJUSTMENT_TEXT } from './adjustmentText';

/** FR-STK-04/05: damage records and stock counts. */
export const AdjustmentsPage = ({ type }: { type: AdjustmentType }) => {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const { data, isFetching } = useListAdjustmentsQuery({
    type,
    page,
    limit: 25,
    status: (status || undefined) as never,
  });
  const text = ADJUSTMENT_TEXT[type];

  const columns: Column<AdjustmentDto>[] = [
    {
      key: 'number',
      header: 'Number',
      render: (a) => <span className="font-mono text-xs font-semibold">{a.number}</span>,
    },
    { key: 'date', header: 'Date', render: (a) => formatDate(a.date) },
    {
      key: 'items',
      header: 'Materials',
      render: (a) => a.lines.map((l) => l.material.name).join(', '),
    },
    ...(type === 'damage'
      ? [{ key: 'reason', header: 'Reason', render: (a: AdjustmentDto) => a.reason?.name ?? '—' }]
      : []),
    { key: 'status', header: 'Status', render: (a) => <StatusBadge status={a.status} /> },
    {
      key: 'by',
      header: 'Entered by',
      className: 'hidden md:table-cell',
      render: (a) => a.createdBy.name,
    },
  ];

  return (
    <>
      <PageHeader
        title={text.title}
        description={text.description}
        actions={
          can('stockAdjustments:create') && (
            <Button
              icon={<Plus className="h-4 w-4" />}
              onClick={() => navigate(`/stock/${type}/new`)}
            >
              New {text.singular}
            </Button>
          )
        }
      />
      <div className="w-44">
        <SelectField
          aria-label="Status"
          placeholder="Any status"
          options={['draft', 'submitted', 'approved', 'rejected'].map((s) => ({
            value: s,
            label: s[0]!.toUpperCase() + s.slice(1),
          }))}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        />
      </div>
      <div className="space-y-3">
        <DataTable
          columns={columns}
          rows={data?.data}
          rowKey={(a) => a.id}
          loading={isFetching && !data}
          onRowClick={(a) => navigate(`/stock/${type}/${a.id}`)}
          emptyText={`No ${text.singular}s yet`}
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
