import { SYSTEM_ROLES, type NotificationType, type PermissionKey } from '@jb/contracts';
import type { Db } from '../../lib/prisma';

export interface NotificationPayload {
  title: string;
  body?: string;
  link?: string;
  entity?: string;
  entityId?: string;
}

/**
 * FR-NTF-01/02: sends a notification to every active user whose role receives this type.
 * With `permission`, only users who also hold it (e.g. approvers) are included.
 */
export const notifyRoles = async (
  c: Db,
  type: NotificationType,
  payload: NotificationPayload,
  opts: { permission?: PermissionKey; excludeUserId?: string } = {},
) => {
  const rules = await c.notificationRule.findMany({ where: { type }, select: { roleId: true } });
  if (!rules.length) return 0;
  const users = await c.user.findMany({
    where: {
      active: true,
      roleId: { in: rules.map((r) => r.roleId) },
      ...(opts.excludeUserId ? { NOT: { id: opts.excludeUserId } } : {}),
    },
    include: { role: { include: { permissions: true } } },
  });
  const recipients = users.filter((u) => {
    if (!u.role.active) return false;
    if (!opts.permission || u.role.code === SYSTEM_ROLES.admin) return true;
    const [module, action] = opts.permission.split(':');
    return u.role.permissions.some((p) => p.module === module && p.action === action);
  });
  if (recipients.length) {
    await c.notification.createMany({
      data: recipients.map((u) => ({ userId: u.id, type, ...payload })),
    });
  }
  return recipients.length;
};

/** Sends to one user (e.g. the approval result to the person who submitted), if their role receives the type. */
export const notifyUser = async (
  c: Db,
  userId: string,
  type: NotificationType,
  payload: NotificationPayload,
) => {
  const user = await c.user.findUnique({ where: { id: userId } });
  if (!user?.active) return;
  const rule = await c.notificationRule.findUnique({
    where: { type_roleId: { type, roleId: user.roleId } },
  });
  if (!rule) return;
  await c.notification.create({ data: { userId, type, ...payload } });
};
