import { Search } from 'lucide-react';
import { useState } from 'react';
import { AUDIT_ACTIONS, type AuditAction, type AuditLogDto } from '@jb/contracts';
import {
  Button,
  DataTable,
  Modal,
  PageHeader,
  Pagination,
  SelectField,
  TextField,
  formatDateTime,
  inputClass,
  type Column,
} from '@jb/ui';
import { useDebounced } from '@/hooks/useDebounced';
import { useListAuditLogsQuery } from '@/services/auditApi';

const actionTone: Partial<Record<string, string>> = {
  login_failed: 'bg-rose-100 text-rose-700',
  lockout: 'bg-rose-100 text-rose-700',
  delete: 'bg-rose-100 text-rose-700',
  deactivate: 'bg-amber-100 text-amber-700',
  create: 'bg-emerald-100 text-emerald-700',
  approve: 'bg-emerald-100 text-emerald-700',
};

const Json = ({ value }: { value: unknown }) =>
  value === null || value === undefined ? (
    <p className="text-sm text-slate-400">—</p>
  ) : (
    <pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
      {JSON.stringify(value, null, 2)}
    </pre>
  );

/** FR-AUD-02: read-only audit log. */
export const AuditLogPage = () => {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState<AuditAction | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [open, setOpen] = useState<AuditLogDto | null>(null);
  const debounced = useDebounced(search);

  const { data, isFetching } = useListAuditLogsQuery({
    page,
    limit: 25,
    search: debounced || undefined,
    action: action || undefined,
    from: from || undefined,
    to: to || undefined,
  });

  const columns: Column<AuditLogDto>[] = [
    {
      key: 'time',
      header: 'When',
      render: (r) => <span className="whitespace-nowrap">{formatDateTime(r.createdAt)}</span>,
    },
    { key: 'user', header: 'User', render: (r) => r.username ?? '—' },
    {
      key: 'action',
      header: 'Action',
      render: (r) => (
        <span
          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${actionTone[r.action] ?? 'bg-slate-100 text-slate-600'}`}
        >
          {r.action.replaceAll('_', ' ')}
        </span>
      ),
    },
    {
      key: 'record',
      header: 'Record',
      render: (r) => (
        <span>
          {r.entity}
          {r.entityId && (
            <span className="ml-1 font-mono text-xs text-slate-400">{r.entityId.slice(0, 8)}</span>
          )}
        </span>
      ),
    },
    {
      key: 'ip',
      header: 'IP',
      className: 'hidden md:table-cell',
      render: (r) => <span className="font-mono text-xs">{r.ip ?? '—'}</span>,
    },
    {
      key: 'view',
      header: <span className="sr-only">Details</span>,
      className: 'text-right',
      render: (r) =>
        (r.oldValue !== null || r.newValue !== null) && (
          <Button variant="ghost" size="sm" onClick={() => setOpen(r)}>
            Details
          </Button>
        ),
    },
  ];

  const resetPage =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every change, approval and sign-in, with who did it and when. Entries cannot be edited."
      />

      <div className="flex flex-wrap items-end gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="absolute top-3 left-3 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => resetPage(setSearch)(e.target.value)}
            placeholder="Search user, record or id"
            className={`${inputClass()} pl-9`}
            aria-label="Search audit log"
          />
        </div>
        <div className="w-44">
          <SelectField
            aria-label="Action"
            placeholder="All actions"
            options={AUDIT_ACTIONS.map((a) => ({ value: a, label: a.replaceAll('_', ' ') }))}
            value={action}
            onChange={(e) => resetPage(setAction)(e.target.value as AuditAction | '')}
          />
        </div>
        <div className="w-40">
          <TextField
            type="date"
            aria-label="From"
            value={from}
            onChange={(e) => resetPage(setFrom)(e.target.value)}
          />
        </div>
        <div className="w-40">
          <TextField
            type="date"
            aria-label="To"
            value={to}
            onChange={(e) => resetPage(setTo)(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-3">
        <DataTable
          columns={columns}
          rows={data?.data}
          rowKey={(r) => r.id}
          loading={isFetching && !data}
          emptyText="No entries match"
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

      <Modal
        open={!!open}
        onClose={() => setOpen(null)}
        size="lg"
        title={open ? `${open.action.replaceAll('_', ' ')} · ${open.entity}` : ''}
        description={
          open
            ? `${open.username ?? 'system'} · ${formatDateTime(open.createdAt)} · ${open.ip ?? ''}`
            : undefined
        }
      >
        {open && (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">Before</p>
              <Json value={open.oldValue} />
            </div>
            <div className="space-y-2">
              <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">After</p>
              <Json value={open.newValue} />
            </div>
          </div>
        )}
      </Modal>
    </>
  );
};
