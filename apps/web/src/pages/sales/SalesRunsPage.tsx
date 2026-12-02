import { AlertTriangle, ArrowLeft, Download, RefreshCw, Upload } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { SalesLineDto, SalesRunDto } from '@jb/contracts';
import {
  Button,
  DataTable,
  PageHeader,
  Pagination,
  StatCard,
  StatusBadge,
  formatDate,
  formatDateTime,
  formatMoney,
  type Column,
} from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage } from '@/lib/apiError';
import { downloadFile } from '@/lib/download';
import { fmtQty } from '@/lib/num';
import {
  useSalesRunQuery,
  useSalesRunsQuery,
  useSyncNowMutation,
  useSyncStatusQuery,
} from '@/services/salesApi';

const SOURCE = { api: 'Sales app', csv: 'File', manual: 'Manual' } as const;

/** FR-SAL-09: every import run with its counts; FR-SAL-01: the sales app connection and "Sync now". */
export const SalesRunsPage = () => {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const [page, setPage] = useState(1);
  const { data, isFetching } = useSalesRunsQuery({ page, limit: 25 });
  const { data: sync } = useSyncStatusQuery();
  const [syncNow, syncState] = useSyncNowMutation();

  const columns: Column<SalesRunDto>[] = [
    {
      key: 'n',
      header: 'Run',
      render: (r) => (
        <span className="font-mono text-xs font-semibold whitespace-nowrap">{r.number}</span>
      ),
    },
    {
      key: 'when',
      header: 'When',
      render: (r) => (
        <span className="whitespace-nowrap">
          {formatDateTime(r.startedAt)}
          <span className="block text-xs text-slate-400">{r.createdBy?.name ?? 'Scheduled'}</span>
        </span>
      ),
    },
    {
      key: 'src',
      header: 'Source',
      render: (r) => (
        <span>
          {SOURCE[r.source]}
          {r.fileName && <span className="block text-xs text-slate-400">{r.fileName}</span>}
        </span>
      ),
    },
    { key: 'read', header: 'Read', className: 'text-right', render: (r) => r.linesRead },
    {
      key: 'imp',
      header: 'Imported',
      className: 'text-right',
      render: (r) => <span className="font-semibold">{r.imported}</span>,
    },
    { key: 'skip', header: 'Duplicates', className: 'text-right', render: (r) => r.skipped || '—' },
    {
      key: 'map',
      header: 'Need mapping',
      className: 'text-right',
      render: (r) =>
        r.pendingMapping ? (
          <span className="font-semibold text-amber-600">{r.pendingMapping}</span>
        ) : (
          '—'
        ),
    },
    {
      key: 'fail',
      header: 'Failed',
      className: 'text-right',
      render: (r) =>
        r.failed ? <span className="font-semibold text-rose-700">{r.failed}</span> : '—',
    },
    { key: 'st', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
  ];

  return (
    <>
      <PageHeader
        title="Sales import"
        description="Sales come in from the sales app, from a file, or typed in. Each sale takes finished stock, oldest first, and records its cost."
        actions={
          can('salesImport:create') && (
            <>
              <Button
                variant="secondary"
                icon={<RefreshCw className="h-4 w-4" />}
                loading={syncState.isLoading}
                disabled={!sync?.connected}
                title={sync?.connected ? undefined : 'No sales app connection yet'}
                onClick={async () => {
                  try {
                    const run = await syncNow().unwrap();
                    toast.success(`${run.number}: ${run.imported} imported`);
                  } catch (e) {
                    toast.error(errorMessage(e));
                  }
                }}
              >
                Sync now
              </Button>
              <Button
                icon={<Upload className="h-4 w-4" />}
                onClick={() => navigate('/sales/import')}
              >
                Import file
              </Button>
            </>
          )
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Sales app"
          value={sync?.connected ? sync.adapter : 'Not connected'}
          subtitle={
            sync?.connected
              ? `Every ${sync.intervalMinutes} minutes`
              : 'Waiting for the sales app’s API details; use file import meanwhile'
          }
        />
        <StatCard
          label="Last sync"
          value={sync?.lastSyncAt ? formatDateTime(sync.lastSyncAt) : '—'}
        />
        <StatCard label="Runs" value={data?.meta.total ?? '—'} />
      </div>
      <div className="space-y-3">
        <DataTable
          columns={columns}
          rows={data?.data}
          rowKey={(r) => r.id}
          loading={isFetching && !data}
          onRowClick={(r) => navigate(`/sales/runs/${r.id}`)}
          emptyText="No sales imported yet"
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

/** FR-SAL-06/09: one run: its lines, error rows (downloadable) and shortages. */
export const SalesRunDetailPage = () => {
  const { id } = useParams();
  const { data: r, isLoading, error } = useSalesRunQuery(id!);
  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>;
  if (!r) return <p className="text-sm text-danger">{errorMessage(error, 'Run not found')}</p>;

  const columns: Column<SalesLineDto>[] = [
    {
      key: 'd',
      header: 'Sale',
      render: (l) => (
        <span className="whitespace-nowrap">
          {formatDate(l.saleDate)} {l.saleTime ?? ''}
          <span className="block text-xs text-slate-400">
            {l.receiptNo ?? ''}
            {l.lineNo ? ` · line ${l.lineNo}` : ''}
          </span>
        </span>
      ),
    },
    {
      key: 'i',
      header: 'Item',
      render: (l) =>
        l.foodItem ? (
          <span className="font-semibold text-slate-900">{l.foodItem.name}</span>
        ) : (
          <span className="text-amber-700">
            {l.itemCode ?? l.itemName} <span className="text-xs">(needs mapping)</span>
          </span>
        ),
    },
    {
      key: 'q',
      header: 'Quantity',
      className: 'text-right',
      render: (l) => (
        <span className="whitespace-nowrap">
          {fmtQty(l.qty, l.foodItem?.unit)}
          {l.shortageQty && (
            <span
              className="flex items-center justify-end gap-1 text-xs font-semibold text-amber-600"
              title="Finished stock was short (FR-SAL-07)"
            >
              <AlertTriangle className="h-3 w-3" /> short {fmtQty(l.shortageQty)}
            </span>
          )}
        </span>
      ),
    },
    {
      key: 'a',
      header: 'Net amount',
      className: 'text-right',
      render: (l) => formatMoney(l.netAmount),
    },
    {
      key: 'c',
      header: 'Cost of goods',
      className: 'text-right',
      render: (l) => (l.cogs ? formatMoney(l.cogs) : '—'),
    },
  ];

  return (
    <>
      <Link
        to="/sales/runs"
        className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> Sales import
      </Link>
      <PageHeader
        title={`${r.number} · ${SOURCE[r.source]}`}
        description={`${formatDateTime(r.startedAt)}${r.fileName ? ` · ${r.fileName}` : ''}${r.createdBy ? ` · ${r.createdBy.name}` : ''}`}
        actions={<StatusBadge status={r.status} />}
      />
      {r.message && (
        <p className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {r.message}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Read" value={r.linesRead} />
        <StatCard label="Imported" value={r.imported} />
        <StatCard label="Duplicates skipped" value={r.skipped} />
        <StatCard label="Need mapping" value={r.pendingMapping} />
        <StatCard label="Failed" value={r.failed} />
        <StatCard label="Stock short" value={r.shortages} />
      </div>
      {r.pendingMapping > 0 && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {r.pendingMapping} line{r.pendingMapping === 1 ? ' is' : 's are'} waiting for an item
          mapping.{' '}
          <Link to="/sales/mapping" className="font-semibold underline">
            Map them
          </Link>{' '}
          and they import at once.
        </p>
      )}
      {r.errorRows.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-rose-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Rows that could not be read</h2>
            <Button
              variant="secondary"
              size="sm"
              icon={<Download className="h-4 w-4" />}
              onClick={() =>
                downloadFile(`/sales/runs/${r.id}/errors.csv`, `${r.number}-errors.csv`).catch(
                  (e: Error) => toast.error(e.message),
                )
              }
            >
              Download to fix
            </Button>
          </div>
          <ul className="divide-y divide-slate-100 text-sm">
            {r.errorRows.slice(0, 50).map((e) => (
              <li key={e.rowNo} className="py-2">
                <span className="font-semibold">Row {e.rowNo}:</span>{' '}
                <span className="text-rose-700">{e.errors.join('; ')}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <DataTable
        columns={columns}
        rows={r.lines}
        rowKey={(l) => l.id}
        emptyText="No lines imported in this run"
      />
    </>
  );
};
