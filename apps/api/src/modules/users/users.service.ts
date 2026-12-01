import bcrypt from 'bcryptjs';
import {
  SYSTEM_ROLES,
  createUserSchema,
  updateUserSchema,
  userListQuerySchema,
  type CreateUserInput,
  type ResetPasswordInput,
  type UpdateUserInput,
  type UserDto,
  type UserListQuery,
} from '@jb/contracts';
import type { Prisma } from '@jb/db';
import { env } from '../../config/env';
import { writeAudit, type AuditMeta } from '../../lib/audit';
import { pageMeta } from '../../lib/http';
import { db, type Db } from '../../lib/prisma';
import { AppError } from '../../utils/AppError';

const include = { role: { select: { id: true, name: true, code: true } } } as const;
type UserRow = Prisma.UserGetPayload<{ include: typeof include }>;

export const toUserDto = (u: UserRow): UserDto => ({
  id: u.id,
  name: u.name,
  username: u.username,
  email: u.email,
  phone: u.phone,
  role: u.role,
  branchId: u.branchId,
  kitchenId: u.kitchenId,
  active: u.active,
  locked: !!u.lockedUntil && u.lockedUntil.getTime() > Date.now(),
  lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
  createdAt: u.createdAt.toISOString(),
});

/** Audit snapshot without the password hash. */
const snapshot = (u: UserRow) => {
  const { passwordHash: _hash, ...rest } = u;
  return rest;
};

export const listUsers = async (raw: UserListQuery) => {
  const q = userListQuerySchema.parse(raw);
  const where: Prisma.UserWhereInput = {
    ...(q.roleId ? { roleId: q.roleId } : {}),
    ...(q.active ? { active: q.active === 'true' } : {}),
    ...(q.search
      ? {
          OR: [
            { name: { contains: q.search, mode: 'insensitive' } },
            { username: { contains: q.search, mode: 'insensitive' } },
            { email: { contains: q.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    db().user.findMany({
      where,
      include,
      orderBy: { name: 'asc' },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    db().user.count({ where }),
  ]);
  return { data: rows.map(toUserDto), meta: pageMeta(q.page, q.limit, total) };
};

export const getUser = async (id: string) => {
  const user = await db().user.findUnique({ where: { id }, include });
  if (!user) throw AppError.notFound('User');
  return toUserDto(user);
};

const checkRefs = async (
  client: Db,
  ref: { roleId?: string; branchId?: string | null; kitchenId?: string | null },
) => {
  if (ref.roleId) {
    const role = await client.role.findUnique({ where: { id: ref.roleId } });
    if (!role?.active) throw AppError.badRequest('Pick an active role', 'INVALID_ROLE');
  }
  if (ref.branchId && !(await client.branch.findUnique({ where: { id: ref.branchId } }))) {
    throw AppError.badRequest('Branch not found', 'INVALID_BRANCH');
  }
  if (ref.kitchenId) {
    const kitchen = await client.kitchen.findUnique({ where: { id: ref.kitchenId } });
    if (!kitchen) throw AppError.badRequest('Kitchen not found', 'INVALID_KITCHEN');
    if (ref.branchId && kitchen.branchId !== ref.branchId) {
      throw AppError.badRequest('That kitchen belongs to another branch', 'INVALID_KITCHEN');
    }
  }
};

const ensureUnique = async (
  client: Db,
  username?: string,
  email?: string | null,
  exceptId?: string,
) => {
  const not = exceptId ? { NOT: { id: exceptId } } : {};
  if (username && (await client.user.findFirst({ where: { username, ...not } }))) {
    throw AppError.conflict('That username is taken', 'USERNAME_TAKEN');
  }
  if (email && (await client.user.findFirst({ where: { email, ...not } }))) {
    throw AppError.conflict('That email is already used', 'EMAIL_TAKEN');
  }
};

/** FR-USR-01: the Admin creates every login; there is no self-registration. */
export const createUser = async (raw: CreateUserInput, meta: AuditMeta) => {
  const input = createUserSchema.parse(raw);
  const passwordHash = await bcrypt.hash(input.password, env().BCRYPT_ROUNDS);
  return db().$transaction(async (tx) => {
    await ensureUnique(tx, input.username, input.email);
    await checkRefs(tx, input);
    const user = await tx.user.create({
      data: {
        name: input.name,
        username: input.username,
        email: input.email ?? null,
        phone: input.phone ?? null,
        roleId: input.roleId,
        branchId: input.branchId ?? null,
        kitchenId: input.kitchenId ?? null,
        passwordHash,
      },
      include,
    });
    await writeAudit(tx, meta, {
      action: 'create',
      entity: 'user',
      entityId: user.id,
      newValue: snapshot(user),
    });
    return toUserDto(user);
  });
};

export const updateUser = async (id: string, raw: UpdateUserInput, meta: AuditMeta) => {
  const input = updateUserSchema.parse(raw);
  return db().$transaction(async (tx) => {
    const before = await tx.user.findUnique({ where: { id }, include });
    if (!before) throw AppError.notFound('User');

    await ensureUnique(tx, input.username, input.email, id);
    await checkRefs(tx, {
      roleId: input.roleId,
      branchId: input.branchId === undefined ? before.branchId : input.branchId,
      kitchenId: input.kitchenId === undefined ? before.kitchenId : input.kitchenId,
    });

    // FR-USR-05: never remove the last active Admin.
    if (before.active && before.role.code === SYSTEM_ROLES.admin) {
      const newRole = input.roleId
        ? await tx.role.findUnique({ where: { id: input.roleId } })
        : before.role;
      if (input.active === false || newRole?.code !== SYSTEM_ROLES.admin) {
        const others = await tx.user.count({
          where: { active: true, role: { code: SYSTEM_ROLES.admin }, NOT: { id } },
        });
        if (others === 0)
          throw AppError.conflict('At least one active Admin must remain', 'LAST_ADMIN');
      }
    }

    const user = await tx.user.update({
      where: { id },
      data: {
        name: input.name,
        username: input.username,
        email: input.email,
        phone: input.phone,
        roleId: input.roleId,
        branchId: input.branchId,
        kitchenId: input.kitchenId,
        active: input.active,
      },
      include,
    });
    if (input.active === false) {
      await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await writeAudit(tx, meta, {
      action: input.active === false && before.active ? 'deactivate' : 'update',
      entity: 'user',
      entityId: id,
      oldValue: snapshot(before),
      newValue: snapshot(user),
    });
    return toUserDto(user);
  });
};

/** FR-USR-06: the Admin resets a password; this also unlocks the account and ends its sessions. */
export const resetPassword = async (id: string, input: ResetPasswordInput, meta: AuditMeta) => {
  const passwordHash = await bcrypt.hash(input.newPassword, env().BCRYPT_ROUNDS);
  await db().$transaction(async (tx) => {
    if (!(await tx.user.findUnique({ where: { id } }))) throw AppError.notFound('User');
    await tx.user.update({
      where: { id },
      data: { passwordHash, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null },
    });
    await tx.session.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await writeAudit(tx, meta, { action: 'password_reset', entity: 'user', entityId: id });
  });
};

export const unlockUser = async (id: string, meta: AuditMeta) => {
  await db().$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id } });
    if (!user) throw AppError.notFound('User');
    await tx.user.update({ where: { id }, data: { failedLoginCount: 0, lockedUntil: null } });
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'user',
      entityId: id,
      oldValue: { lockedUntil: user.lockedUntil },
      newValue: { lockedUntil: null },
    });
  });
};
