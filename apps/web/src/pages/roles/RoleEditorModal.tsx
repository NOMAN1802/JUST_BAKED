import { useState } from 'react';
import { toast } from 'sonner';
import {
  ACTIONS,
  MODULES,
  MODULE_LABELS,
  SYSTEM_ROLES,
  createRoleSchema,
  type PermissionKey,
  type RoleDto,
} from '@jb/contracts';
import { Button, Checkbox, Modal, TextField } from '@jb/ui';
import { errorMessage } from '@/lib/apiError';
import { useCreateRoleMutation, useUpdateRoleMutation } from '@/services/rolesApi';

export interface RoleEditorModalProps {
  open: boolean;
  /** Null to create a role. */
  role: RoleDto | null;
  onClose: () => void;
}

/** FR-USR-03: role name, kitchen restriction and the module × action permission matrix. */
export const RoleEditorModal = ({ open, role, onClose }: RoleEditorModalProps) =>
  open ? <RoleEditor key={role?.id ?? 'new'} role={role} onClose={onClose} /> : null;

/** Mounted fresh for each role, so its form state starts from that role. */
const RoleEditor = ({ role, onClose }: Omit<RoleEditorModalProps, 'open'>) => {
  const locked = role?.code === SYSTEM_ROLES.admin;
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [restrict, setRestrict] = useState(role?.restrictToOwnKitchen ?? false);
  const [perms, setPerms] = useState<Set<PermissionKey>>(() => new Set(role?.permissions ?? []));
  const [nameError, setNameError] = useState<string>();
  const [createRole, createState] = useCreateRoleMutation();
  const [updateRole, updateState] = useUpdateRoleMutation();

  const toggle = (key: PermissionKey) =>
    setPerms((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const toggleRow = (module: (typeof MODULES)[number]) =>
    setPerms((prev) => {
      const keys = ACTIONS.map((a) => `${module}:${a}` as PermissionKey);
      const allOn = keys.every((k) => prev.has(k));
      const next = new Set(prev);
      keys.forEach((k) => (allOn ? next.delete(k) : next.add(k)));
      return next;
    });

  const save = async () => {
    const body = {
      name,
      description: description || null,
      restrictToOwnKitchen: restrict,
      permissions: [...perms],
    };
    const parsed = createRoleSchema.safeParse(body);
    if (!parsed.success) {
      setNameError(
        parsed.error.issues.find((i) => i.path[0] === 'name')?.message ?? 'Check the form',
      );
      return;
    }
    try {
      if (role) await updateRole({ id: role.id, body }).unwrap();
      else await createRole(body).unwrap();
      toast.success(role ? 'Role updated. Changes apply on the next request.' : 'Role created');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={role ? (locked ? 'Admin role' : `Edit ${role.name}`) : 'New role'}
      description={
        locked
          ? 'The Admin role always has every permission and cannot be changed.'
          : 'Tick what this role may do in each area.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {locked ? 'Close' : 'Cancel'}
          </Button>
          {!locked && (
            <Button
              onClick={() => void save()}
              loading={createState.isLoading || updateState.isLoading}
            >
              {role ? 'Save role' : 'Create role'}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Role name"
            required
            value={name}
            disabled={locked}
            error={nameError}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            label="Description"
            value={description}
            disabled={locked}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <Checkbox
          label="Own kitchen only"
          description="Users with this role only see and enter data for their own kitchen (FR-USR-04)"
          checked={restrict}
          disabled={locked}
          onChange={(e) => setRestrict(e.target.checked)}
        />

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2 text-left">Area</th>
                {ACTIONS.map((a) => (
                  <th key={a} className="px-3 py-2 text-center">
                    {a}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {MODULES.map((m) => (
                <tr key={m} className="hover:bg-slate-50/60">
                  <td className="px-4 py-2">
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => toggleRow(m)}
                      className="font-medium text-slate-700 hover:text-brand disabled:hover:text-slate-700"
                      title="Toggle the whole row"
                    >
                      {MODULE_LABELS[m]}
                    </button>
                  </td>
                  {ACTIONS.map((a) => {
                    const key = `${m}:${a}` as PermissionKey;
                    return (
                      <td key={a} className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-brand"
                          checked={perms.has(key)}
                          disabled={locked}
                          onChange={() => toggle(key)}
                          aria-label={`${MODULE_LABELS[m]}: ${a}`}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-400">{perms.size} permissions selected</p>
      </div>
    </Modal>
  );
};
