import { KeyRound, Lock, Pencil, Search, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { UserDto } from '@jb/contracts';
import {
  Button,
  DataTable,
  PageHeader,
  Pagination,
  SelectField,
  StatusBadge,
  formatDateTime,
  inputClass,
  type Column,
} from '@jb/ui';
import { useDebounced } from '@/hooks/useDebounced';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage } from '@/lib/apiError';
import { useGetOrgQuery } from '@/services/orgApi';
import { useListRolesQuery } from '@/services/rolesApi';
import { useListUsersQuery, useUnlockUserMutation } from '@/services/usersApi';
import { ResetPasswordModal } from './ResetPasswordModal';
import { UserFormModal } from './UserFormModal';

/** FR-USR-01: Users screen. */
export const UsersPage = () => {
  const { can } = usePermissions();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [roleId, setRoleId] = useState('');
  const [active, setActive] = useState<'' | 'true' | 'false'>('true');
  const [editing, setEditing] = useState<UserDto | null | undefined>(undefined);
  const [resetting, setResetting] = useState<UserDto | null>(null);
  const debouncedSearch = useDebounced(search);

  const { data, isFetching } = useListUsersQuery({
    page,
    limit: 20,
    search: debouncedSearch || undefined,
    roleId: roleId || undefined,
    active: active || undefined,
  });
  const { data: roles = [] } = useListRolesQuery();
  const { data: org = [] } = useGetOrgQuery();
  const [unlock] = useUnlockUserMutation();
  const kitchenName = (id: string | null) =>
    org.flatMap((b) => b.kitchens).find((k) => k.id === id)?.name ?? '—';
  const canEdit = can('users:edit');

  const columns: Column<UserDto>[] = [
    {
      key: 'name',
      header: 'Name',
      render: (u) => (
        <div>
          <p className="font-semibold text-slate-900">{u.name}</p>
          <p className="text-xs text-slate-400">@{u.username}</p>
        </div>
      ),
    },
    { key: 'role', header: 'Role', render: (u) => u.role.name },
    {
      key: 'contact',
      header: 'Contact',
      className: 'hidden md:table-cell',
      render: (u) => (
        <div className="text-xs">
          <p>{u.email ?? '—'}</p>
          <p className="text-slate-400">{u.phone ?? ''}</p>
        </div>
      ),
    },
    {
      key: 'kitchen',
      header: 'Kitchen',
      className: 'hidden lg:table-cell',
      render: (u) => kitchenName(u.kitchenId),
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => (
        <div className="flex flex-wrap gap-1">
          <StatusBadge status={u.active ? 'active' : 'inactive'} />
          {u.locked && <StatusBadge status="locked" />}
        </div>
      ),
    },
    {
      key: 'lastLogin',
      header: 'Last sign-in',
      className: 'hidden lg:table-cell',
      render: (u) => (u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (u) =>
        canEdit && (
          <div className="flex justify-end gap-1">
            {u.locked && (
              <Button
                variant="ghost"
                size="sm"
                icon={<Lock className="h-4 w-4" />}
                onClick={() =>
                  unlock(u.id)
                    .unwrap()
                    .then(() => toast.success(`${u.name} unlocked`))
                    .catch((e) => toast.error(errorMessage(e)))
                }
              >
                Unlock
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              icon={<KeyRound className="h-4 w-4" />}
              onClick={() => setResetting(u)}
            >
              Reset
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={<Pencil className="h-4 w-4" />}
              onClick={() => setEditing(u)}
            >
              Edit
            </Button>
          </div>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Users"
        description="Staff logins. Only the Admin can create users; there is no self sign-up."
        actions={
          can('users:create') && (
            <Button icon={<UserPlus className="h-4 w-4" />} onClick={() => setEditing(null)}>
              New user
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
            placeholder="Search name, username or email"
            className={`${inputClass()} pl-9`}
            aria-label="Search users"
          />
        </div>
        <div className="w-44">
          <SelectField
            aria-label="Role"
            placeholder="All roles"
            options={roles.map((r) => ({ value: r.id, label: r.name }))}
            value={roleId}
            onChange={(e) => {
              setRoleId(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="w-36">
          <SelectField
            aria-label="Status"
            placeholder="Any status"
            options={[
              { value: 'true', label: 'Active' },
              { value: 'false', label: 'Inactive' },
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
          rowKey={(u) => u.id}
          loading={isFetching && !data}
          emptyText="No users match"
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

      <UserFormModal
        open={editing !== undefined}
        user={editing ?? null}
        onClose={() => setEditing(undefined)}
      />
      <ResetPasswordModal user={resetting} onClose={() => setResetting(null)} />
    </>
  );
};
