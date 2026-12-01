import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { createUserSchema, type updateUserSchema, type UserDto } from '@jb/contracts';
import { Button, Checkbox, Modal, SelectField, TextField } from '@jb/ui';
import { applyFieldErrors, errorMessage } from '@/lib/apiError';
import { useGetOrgQuery } from '@/services/orgApi';
import { useListRolesQuery } from '@/services/rolesApi';
import { useCreateUserMutation, useUpdateUserMutation } from '@/services/usersApi';

/** Create needs a password; edit has none (the Admin resets passwords separately). */
const createForm = createUserSchema.extend({ active: z.boolean().optional() });
const editForm = createUserSchema.extend({
  password: z.string().optional(),
  active: z.boolean().optional(),
});
type FormValues = z.input<typeof editForm>;
type EditValues = z.input<typeof updateUserSchema>;

export interface UserFormModalProps {
  open: boolean;
  onClose: () => void;
  /** Null to create a user. */
  user: UserDto | null;
}

/** FR-USR-01: create or edit a user (name, username, email, phone, role, branch and kitchen). */
export const UserFormModal = ({ open, onClose, user }: UserFormModalProps) => {
  const editing = !!user;
  const { data: roles = [] } = useListRolesQuery();
  const { data: org = [] } = useGetOrgQuery();
  const [createUser, createState] = useCreateUserMutation();
  const [updateUser, updateState] = useUpdateUserMutation();

  const {
    register,
    handleSubmit,
    reset,
    control,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(editing ? editForm : (createForm as unknown as typeof editForm)),
  });

  useEffect(() => {
    if (!open) return;
    const defaultBranch = org[0]?.id ?? '';
    reset({
      name: user?.name ?? '',
      username: user?.username ?? '',
      email: user?.email ?? '',
      phone: user?.phone ?? '',
      roleId: user?.role.id ?? '',
      branchId: user ? (user.branchId ?? '') : defaultBranch,
      kitchenId: user ? (user.kitchenId ?? '') : (org[0]?.kitchens[0]?.id ?? ''),
      password: '',
      active: user?.active ?? true,
    });
  }, [open, user, org, reset]);

  const roleId = useWatch({ control, name: 'roleId' });
  const selectedRole = roles.find((r) => r.id === roleId);
  // Every kitchen, labelled with its branch when there are several. The API checks the kitchen
  // belongs to the chosen branch. (Options must not depend on a watched value, or the default
  // kitchen is set before its option exists.)
  const kitchens = useMemo(
    () =>
      org.flatMap((b) =>
        b.kitchens.map((k) => ({
          value: k.id,
          label: org.length > 1 ? `${k.name} (${b.name})` : k.name,
        })),
      ),
    [org],
  );

  const onSubmit = handleSubmit(async (values) => {
    try {
      if (editing) {
        const { password: _pw, ...rest } = values;
        await updateUser({ id: user.id, body: rest as EditValues }).unwrap();
        toast.success('User updated');
      } else {
        await createUser({ ...values, password: values.password ?? '' }).unwrap();
        toast.success('User created');
      }
      onClose();
    } catch (e) {
      if (!applyFieldErrors(e, setError)) toast.error(errorMessage(e));
    }
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Edit ${user.name}` : 'New user'}
      description={editing ? `@${user.username}` : 'Staff sign in with this username or email.'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="user-form"
            loading={createState.isLoading || updateState.isLoading}
          >
            {editing ? 'Save changes' : 'Create user'}
          </Button>
        </>
      }
    >
      <form id="user-form" onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <TextField label="Full name" required error={errors.name?.message} {...register('name')} />
        <TextField
          label="Username"
          required
          autoComplete="off"
          error={errors.username?.message}
          {...register('username')}
        />
        <TextField
          label="Email"
          type="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <TextField label="Phone" type="tel" error={errors.phone?.message} {...register('phone')} />
        <SelectField
          label="Role"
          required
          placeholder="Pick a role"
          options={roles.filter((r) => r.active).map((r) => ({ value: r.id, label: r.name }))}
          error={errors.roleId?.message}
          hint={selectedRole?.description ?? undefined}
          {...register('roleId')}
        />
        <SelectField
          label="Branch"
          placeholder="—"
          options={org.map((b) => ({ value: b.id, label: b.name }))}
          error={errors.branchId?.message}
          {...register('branchId')}
        />
        <SelectField
          label="Kitchen"
          placeholder="—"
          required={selectedRole?.restrictToOwnKitchen}
          hint={
            selectedRole?.restrictToOwnKitchen ? 'This role only sees its own kitchen' : undefined
          }
          options={kitchens}
          error={errors.kitchenId?.message}
          {...register('kitchenId')}
        />
        {editing ? (
          <div className="flex items-end pb-2">
            <Checkbox
              label="Active"
              description="Inactive users cannot sign in"
              {...register('active')}
            />
          </div>
        ) : (
          <TextField
            label="Password"
            type="password"
            required
            autoComplete="new-password"
            hint="At least 8 characters, with a letter and a number"
            error={errors.password?.message}
            {...register('password')}
          />
        )}
      </form>
    </Modal>
  );
};
