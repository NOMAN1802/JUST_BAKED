import { KeyRound, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { SYSTEM_ROLES, type RoleDto } from '@jb/contracts';
import { Button, DataTable, PageHeader, StatusBadge, type Column } from '@jb/ui';
import { usePermissions } from '@/hooks/usePermissions';
import { errorMessage } from '@/lib/apiError';
import { useDeleteRoleMutation, useListRolesQuery } from '@/services/rolesApi';
import { RoleEditorModal } from './RoleEditorModal';

/** FR-USR-02/03: roles and their permissions. */
export const RolesPage = () => {
  const { can } = usePermissions();
  const { data: roles, isLoading } = useListRolesQuery();
  const [deleteRole] = useDeleteRoleMutation();
  const [editing, setEditing] = useState<RoleDto | null | undefined>(undefined);

  const remove = async (role: RoleDto) => {
    if (!window.confirm(`Delete the role "${role.name}"? This cannot be undone.`)) return;
    try {
      await deleteRole(role.id).unwrap();
      toast.success('Role deleted');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const columns: Column<RoleDto>[] = [
    {
      key: 'name',
      header: 'Role',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">
            {r.name}
            {r.isSystem && (
              <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 uppercase">
                Built-in
              </span>
            )}
          </p>
          <p className="text-xs text-slate-400">{r.description}</p>
        </div>
      ),
    },
    {
      key: 'scope',
      header: 'Scope',
      render: (r) => (r.restrictToOwnKitchen ? 'Own kitchen' : 'All kitchens'),
    },
    {
      key: 'perms',
      header: 'Permissions',
      render: (r) => (r.code === SYSTEM_ROLES.admin ? 'All' : r.permissions.length),
    },
    { key: 'users', header: 'Users', render: (r) => r.userCount },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.active ? 'active' : 'inactive'} />,
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (r) => (
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            icon={<KeyRound className="h-4 w-4" />}
            onClick={() => setEditing(r)}
          >
            {r.code === SYSTEM_ROLES.admin || !can('roles:edit') ? 'View' : 'Permissions'}
          </Button>
          {!r.isSystem && can('roles:delete') && (
            <Button
              variant="ghost"
              size="sm"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={() => void remove(r)}
              disabled={r.userCount > 0}
            >
              Delete
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Roles"
        description="Four roles come built in. Change what they can do, or add new roles."
        actions={
          can('roles:create') && (
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEditing(null)}>
              New role
            </Button>
          )
        }
      />
      <DataTable columns={columns} rows={roles} rowKey={(r) => r.id} loading={isLoading} />
      <RoleEditorModal
        open={editing !== undefined}
        role={editing ?? null}
        onClose={() => setEditing(undefined)}
      />
    </>
  );
};
