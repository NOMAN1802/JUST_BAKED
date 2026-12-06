import { ArrowLeft, Download, Pencil, Plus, Power, Search, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { MASTER_RESOURCES, type MasterResourceKey } from '@jb/contracts';
import {
  Button,
  DataTable,
  PageHeader,
  Pagination,
  SelectField,
  StatusBadge,
  inputClass,
  type Column,
} from '@jb/ui';
import { useDebounced } from '@/hooks/useDebounced';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage } from '@/lib/apiError';
import { downloadFile } from '@/lib/download';
import { ComingSoonPage } from '@/pages/ComingSoonPage';
import { ForbiddenPage } from '@/pages/ForbiddenPage';
import {
  useDeleteMasterMutation,
  useListMasterQuery,
  useUpdateMasterMutation,
  type MasterRow,
} from '@/services/masterApi';
import { ImportModal } from './ImportModal';
import { MasterFormModal } from './MasterFormModal';
import { MASTER_CONFIGS } from './masterConfigs';

const isResource = (k: string | undefined): k is MasterResourceKey => !!k && k in MASTER_RESOURCES;

/** FR-SET-01..13: one screen for every master list, driven by its config. */
export const MasterListPage = () => {
  const { resource } = useParams();
  if (!isResource(resource)) return <ComingSoonPage />;
  return <MasterList key={resource} resource={resource} />;
};

const MasterList = ({ resource }: { resource: MasterResourceKey }) => {
  const config = MASTER_CONFIGS[resource];
  const module = MASTER_RESOURCES[resource].module;
  const { can } = usePermissions();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState<'' | 'true' | 'false'>('');
  const [editing, setEditing] = useState<MasterRow | null | undefined>(undefined);
  const [importing, setImporting] = useState(false);
  const debounced = useDebounced(search);
  const allowed = can(`${module}:view`);

  const { data, isFetching } = useListMasterQuery(
    {
      resource,
      params: { page, limit: 25, search: debounced || undefined, active: active || undefined },
    },
    { skip: !allowed },
  );
  const [update] = useUpdateMasterMutation();
  const [remove] = useDeleteMasterMutation();

  if (!allowed) return <ForbiddenPage />;

  const toggle = async (row: MasterRow) => {
    try {
      await update({ resource, id: row.id, body: { active: !row.active } }).unwrap();
      toast.success(
        row.active
          ? 'Switched off. It stays in history but cannot be picked for new entries.'
          : 'Switched on',
      );
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const del = async (row: MasterRow) => {
    if (
      !window.confirm(
        `Delete this ${config.singular}? This cannot be undone. Records already in use can only be switched off.`,
      )
    )
      return;
    try {
      await remove({ resource, id: row.id }).unwrap();
      toast.success('Deleted');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const columns: Column<MasterRow>[] = [
    ...config.columns,
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.active ? 'active' : 'inactive'} />,
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right whitespace-nowrap',
      render: (r) => (
        <div className="flex justify-end gap-1">
          {can(`${module}:edit`) && (
            <>
              <Button
                variant="ghost"
                size="sm"
                icon={<Pencil className="h-4 w-4" />}
                onClick={() => setEditing(r)}
              >
                Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={<Power className="h-4 w-4" />}
                onClick={() => void toggle(r)}
              >
                {r.active ? 'Switch off' : 'Switch on'}
              </Button>
            </>
          )}
          {can(`${module}:delete`) && (
            <Button
              variant="ghost"
              size="sm"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={() => void del(r)}
              aria-label="Delete"
            />
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <Link
        to="/setup"
        className="inline-flex items-center gap-1 text-sm text-fg-muted hover:text-brand-fg"
      >
        <ArrowLeft className="h-4 w-4" /> Setup
      </Link>
      <PageHeader
        title={config.title}
        description={config.description}
        actions={
          <>
            {can(`${module}:export`) && (
              <Button
                variant="secondary"
                icon={<Download className="h-4 w-4" />}
                onClick={() =>
                  downloadFile(`/master/${resource}/export`, `${resource}.xlsx`).catch((e: Error) =>
                    toast.error(e.message),
                  )
                }
              >
                Export
              </Button>
            )}
            {can(`${module}:create`) && can(`${module}:edit`) && (
              <Button
                variant="secondary"
                icon={<Upload className="h-4 w-4" />}
                onClick={() => setImporting(true)}
              >
                Import
              </Button>
            )}
            {can(`${module}:create`) && (
              <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEditing(null)}>
                New {config.singular}
              </Button>
            )}
          </>
        }
      />

      <div className="flex flex-wrap items-end gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="absolute top-3 left-3 h-4 w-4 text-fg-subtle" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={`Search ${config.title.toLowerCase()}`}
            className={`${inputClass()} pl-9`}
            aria-label={`Search ${config.title}`}
          />
        </div>
        <div className="w-40">
          <SelectField
            aria-label="Status"
            placeholder="Any status"
            options={[
              { value: 'true', label: 'Active' },
              { value: 'false', label: 'Switched off' },
            ]}
            value={active}
            onChange={(e) => {
              setActive(e.target.value as '' | 'true' | 'false');
              setPage(1);
            }}
          />
        </div>
      </div>

      <div className="space-y-3">
        <DataTable
          columns={columns}
          rows={data?.data}
          rowKey={(r) => r.id}
          loading={isFetching && !data}
          emptyText={
            debounced ? 'Nothing matches your search' : `No ${config.title.toLowerCase()} yet`
          }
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

      <MasterFormModal config={config} row={editing} onClose={() => setEditing(undefined)} />
      <ImportModal config={config} open={importing} onClose={() => setImporting(false)} />
    </>
  );
};
