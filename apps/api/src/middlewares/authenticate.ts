import type { RequestHandler } from 'express';
import { ALL_PERMISSIONS, SYSTEM_ROLES, type PermissionKey } from '@jb/contracts';
import { db } from '../lib/prisma';
import { getSetting } from '../lib/settings';
import { verifyAccessToken } from '../lib/tokens';
import { AppError } from '../utils/AppError';

const TOUCH_EVERY_MS = 60_000;

export const permissionsOf = (role: {
  code: string | null;
  permissions: { module: string; action: string }[];
}): PermissionKey[] =>
  role.code === SYSTEM_ROLES.admin
    ? ALL_PERMISSIONS
    : role.permissions.map((p) => `${p.module}:${p.action}` as PermissionKey);

/**
 * Verifies the bearer token, then checks the session in the database on every request so that
 * logout, deactivation and the idle timeout (FR-USR-07) take effect at once (NFR-05).
 */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.get('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  const claims = token ? await verifyAccessToken(token) : null;
  if (!claims) throw AppError.unauthorized('Please log in', 'TOKEN_INVALID');

  const session = await db().session.findUnique({
    where: { id: claims.sid },
    include: { user: { include: { role: { include: { permissions: true } } } } },
  });
  const now = Date.now();
  if (
    !session ||
    session.userId !== claims.sub ||
    session.revokedAt ||
    session.expiresAt.getTime() <= now
  ) {
    throw AppError.unauthorized('Your session has ended. Please log in again', 'SESSION_ENDED');
  }

  const idleMs = (await getSetting('session.idleMinutes')) * 60_000;
  if (now - session.lastActivityAt.getTime() > idleMs) {
    await db().session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    throw AppError.unauthorized('You were logged out after a period of inactivity', 'SESSION_IDLE');
  }

  const { user } = session;
  if (!user.active || !user.role.active) {
    throw AppError.unauthorized('This account is not active', 'ACCOUNT_INACTIVE');
  }

  if (now - session.lastActivityAt.getTime() > TOUCH_EVERY_MS) {
    await db().session.update({ where: { id: session.id }, data: { lastActivityAt: new Date() } });
  }

  req.auth = {
    userId: user.id,
    username: user.username,
    sessionId: session.id,
    roleId: user.roleId,
    roleCode: user.role.code,
    isAdmin: user.role.code === SYSTEM_ROLES.admin,
    permissions: new Set(permissionsOf(user.role)),
    branchId: user.branchId,
    kitchenId: user.kitchenId,
    restrictToOwnKitchen: user.role.restrictToOwnKitchen,
  };
  next();
};
