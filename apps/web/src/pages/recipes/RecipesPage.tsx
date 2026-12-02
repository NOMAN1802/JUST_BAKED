import { Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { RecipeSummaryDto } from '@jb/contracts';
import {
  Button,
  DataTable,
  PageHeader,
  Pagination,
  SelectField,
  StatusBadge,
  formatDate,
  inputClass,
  type Column,
} from '@jb/ui';
import { useDebounced } from '@/hooks/useDebounced';
import { usePermissions } from '@/hooks/usePermissions';
import { fmtQty } from '@/lib/num';
import { useListRecipesQuery } from '@/services/productionApi';

/** FR-RCP-01: one recipe per food item, with its active version. */
export const RecipesPage = () => {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState<'' | 'true' | 'false'>('true');
  const debounced = useDebounced(search);
  const { data, isFetching } = useListRecipesQuery({
    page,
    limit: 25,
    search: debounced || undefined,
    active: active || undefined,
  });

  const columns: Column<RecipeSummaryDto>[] = [
    {
      key: 'item',
      header: 'Food item',
      render: (r) => (
        <span>
          <span className="font-semibold text-slate-900">{r.foodItem.name}</span>
          <span className="ml-2 font-mono text-xs text-slate-400">{r.foodItem.code}</span>
          {r.foodItem.isPrepared && (
            <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
              Prepared item
            </span>
          )}
        </span>
      ),
    },
    { key: 'section', header: 'Section', render: (r) => r.foodItem.section.name },
    {
      key: 'batch',
      header: 'One batch makes',
      render: (r) =>
        r.activeVersion ? fmtQty(r.activeVersion.expectedOutput, r.foodItem.unit) : '—',
    },
    {
      key: 'lines',
      header: 'Ingredients',
      className: 'text-right',
      render: (r) => r.activeVersion?.lineCount ?? 0,
    },
    {
      key: 'version',
      header: 'Version',
      render: (r) =>
        r.activeVersion
          ? `v${r.activeVersion.versionNo}${r.versionCount > 1 ? ` of ${r.versionCount}` : ''}`
          : '—',
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.active ? 'active' : 'inactive'} />,
    },
    {
      key: 'updated',
      header: 'Changed',
      className: 'hidden lg:table-cell',
      render: (r) => formatDate(r.updatedAt),
    },
  ];

  return (
    <>
      <PageHeader
        title="Recipes"
        description="What goes into one batch of each food item. Changing a recipe that has been used saves a new version; old productions keep theirs."
        actions={
          can('recipes:create') && (
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => navigate('/recipes/new')}>
              New recipe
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
            placeholder="Search food item name or code"
            className={`${inputClass()} pl-9`}
            aria-label="Search recipes"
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
              setActive(e.target.value as typeof active);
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
          onRowClick={(r) => navigate(`/recipes/${r.id}`)}
          emptyText="No recipes yet. Add one for each food item the kitchen makes."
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
