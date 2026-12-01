import {
  ALL_PERMISSIONS,
  SYSTEM_ROLES,
  createRoleSchema,
  updateRoleSchema,
  type CreateRoleInput,
  type PermissionKey,
  type RoleDto,
  type UpdateRoleInput,
} from '@jb/contracts';
import type { Prisma } from '@jb/db';
import { writeAudit, type AuditMeta } from '../../lib/audit';
import { db } from '../../lib/prisma';
import { AppError } from '../../utils/AppError';

const include = { permissions: true, _count: { select: { users: true } } } as const;
type RoleRow = Prisma.RoleGetPayload<{ include: typeof include }>;

export const toRoleDto = (r: RoleRow): RoleDto => ({
  id: r.id,
  code: r.code,
  name: r.name,
  description: r.description,
  isSystem: r.isSystem,
  restrictToOwnKitchen: r.restrictToOwnKitchen,
  active: r.active,
  permissions:
    r.code === SYSTEM_ROLES.admin
      ? ALL_PERMISSIONS
      : r.permissions.map((p) => `${p.module}:${p.action}` as PermissionKey).sort(),
  userCount: r._count.users,
});

const permissionRows = (keys: readonly string[]) =>
  [...new Set(keys)].map((key) => {
    const [module, action] = key.split(':') as [string, string];
    return { module, action };
  });

export const listRoles = async () =>
  (await db().role.findMany({ include, orderBy: [{ isSystem: 'desc' }, { name: 'asc' }] })).map(
    toRoleDto,
  );

export const getRole = async (id: string) => {
  const role = await db().role.findUnique({ where: { id }, include });
  if (!role) throw AppError.notFound('Role');
  return toRoleDto(role);
};

/** FR-USR-03: custom roles with permissions per module and action. */
export const createRole = async (raw: CreateRoleInput, meta: AuditMeta) => {
  const input = createRoleSchema.parse(raw);
  return db().$transaction(async (tx) => {
    const role = await tx.role.create({
      data: {
        name: input.name,
        description: input.description ?? null,
        restrictToOwnKitchen: input.restrictToOwnKitchen,
        permissions: { create: permissionRows(input.permissions) },
      },
      include,
    });
    const dto = toRoleDto(role);
    await writeAudit(tx, meta, {
      action: 'create',
      entity: 'role',
      entityId: role.id,
      newValue: dto,
    });
    return dto;
  });
};

export const updateRole = async (id: string, raw: UpdateRoleInput, meta: AuditMeta) => {
  const input = updateRoleSchema.parse(raw);
  return db().$transaction(async (tx) => {
    const before = await tx.role.findUnique({ where: { id }, include });
    if (!before) throw AppError.notFound('Role');
    if (before.code === SYSTEM_ROLES.admin) {
      throw AppError.badRequest('The Admin role cannot be changed', 'ADMIN_ROLE_LOCKED');
    }
    if (input.active === false && before._count.users > 0) {
      throw AppError.conflict(
        'Move this role’s users to another role before switching it off',
        'ROLE_IN_USE',
      );
    }
    if (input.permissions) {
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      await tx.rolePermission.createMany({
        data: permissionRows(input.permissions).map((p) => ({ ...p, roleId: id })),
      });
    }
    const role = await tx.role.update({
      where: { id },
      data: {
        name: input.name,
        description: input.description,
        restrictToOwnKitchen: input.restrictToOwnKitchen,
        active: input.active,
      },
      include,
    });
    const dto = toRoleDto(role);
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'role',
      entityId: id,
      oldValue: toRoleDto(before),
      newValue: dto,
    });
    return dto;
  });
};

/** Built-in roles cannot be deleted (FR-USR-05); custom roles only when nobody has them. */
export const deleteRole = async (id: string, meta: AuditMeta) => {
  await db().$transaction(async (tx) => {
    const role = await tx.role.findUnique({ where: { id }, include });
    if (!role) throw AppError.notFound('Role');
    if (role.isSystem) throw AppError.badRequest('Built-in roles cannot be deleted', 'SYSTEM_ROLE');
    if (role._count.users > 0) throw AppError.conflict('This role still has users', 'ROLE_IN_USE');
    await tx.role.delete({ where: { id } });
    await writeAudit(tx, meta, {
      action: 'delete',
      entity: 'role',
      entityId: id,
      oldValue: toRoleDto(role),
    });
  });
};
