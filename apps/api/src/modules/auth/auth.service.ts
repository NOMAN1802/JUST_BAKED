import bcrypt from 'bcryptjs';
import type { AuthUser, ChangePasswordInput, LoginInput, LoginResult } from '@jb/contracts';
import type { Prisma } from '@jb/db';
import { env } from '../../config/env';
import { writeAudit, type AuditMeta } from '../../lib/audit';
import { db } from '../../lib/prisma';
import { getSetting } from '../../lib/settings';
import { hashToken, newRefreshToken, signAccessToken } from '../../lib/tokens';
import { permissionsOf } from '../../middlewares/authenticate';
import { AppError } from '../../utils/AppError';

const userInclude = { role: { include: { permissions: true } } } as const;
type UserWithRole = Prisma.UserGetPayload<{ include: typeof userInclude }>;

export const toAuthUser = (u: UserWithRole): AuthUser => ({
  id: u.id,
  name: u.name,
  username: u.username,
  email: u.email,
  role: {
    id: u.role.id,
    code: u.role.code,
    name: u.role.name,
    restrictToOwnKitchen: u.role.restrictToOwnKitchen,
  },
  branchId: u.branchId,
  kitchenId: u.kitchenId,
  permissions: permissionsOf(u.role),
});

const INVALID = 'Invalid username or password';

/** Keeps login timing the same whether or not the user exists. */
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', 10);

export interface IssuedTokens extends LoginResult {
  refreshToken: string;
  refreshExpiresAt: Date;
}

const issue = async (user: UserWithRole, meta: AuditMeta): Promise<IssuedTokens> => {
  const { token, hash } = newRefreshToken();
  const session = await db().session.create({
    data: {
      userId: user.id,
      tokenHash: hash,
      expiresAt: new Date(Date.now() + env().REFRESH_TTL_HOURS * 3_600_000),
      ip: meta.ip,
      userAgent: meta.userAgent,
    },
  });
  return {
    accessToken: await signAccessToken({ sub: user.id, sid: session.id }),
    expiresIn: env().ACCESS_TOKEN_TTL,
    user: toAuthUser(user),
    refreshToken: token,
    refreshExpiresAt: session.expiresAt,
  };
};

const locked = (minutes: number) =>
  new AppError(
    423,
    `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}`,
    'ACCOUNT_LOCKED',
  );

/** FR-USR-06 login with username or email; FR-USR-07 lockout after repeated failures. */
export const login = async (input: LoginInput, meta: AuditMeta): Promise<IssuedTokens> => {
  const key = input.login.trim().toLowerCase();
  const user = await db().user.findFirst({
    where: { OR: [{ username: key }, { email: key }] },
    include: userInclude,
  });
  const failMeta: AuditMeta = {
    ...meta,
    userId: user?.id ?? null,
    username: user?.username ?? key,
  };

  if (!user) {
    await bcrypt.compare(input.password, DUMMY_HASH);
    await writeAudit(db(), failMeta, {
      action: 'login_failed',
      entity: 'auth',
      newValue: { reason: 'unknown_user' },
    });
    throw AppError.unauthorized(INVALID, 'INVALID_CREDENTIALS');
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    await writeAudit(db(), failMeta, {
      action: 'login_failed',
      entity: 'auth',
      entityId: user.id,
      newValue: { reason: 'locked' },
    });
    throw locked(Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000));
  }

  const [maxFails, lockMinutes] = await Promise.all([
    getSetting('auth.maxFailedLogins'),
    getSetting('auth.lockMinutes'),
  ]);
  // FR-USR-06: claim this attempt atomically, and only while the account is not locked, before
  // checking the password, so parallel guesses cannot get past the limit (a read-then-write
  // count lets them all through). The row lock holds until commit, so the count read is ours.
  const now = new Date();
  const fails = await db().$transaction(async (tx) => {
    const claimed = await tx.user.updateMany({
      where: { id: user.id, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] },
      data: { failedLoginCount: { increment: 1 } },
    });
    if (claimed.count === 0) return null;
    const row = await tx.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { failedLoginCount: true },
    });
    return row.failedLoginCount;
  });
  if (fails === null) {
    // Locked by a parallel attempt after the check above.
    await writeAudit(db(), failMeta, {
      action: 'login_failed',
      entity: 'auth',
      entityId: user.id,
      newValue: { reason: 'locked' },
    });
    throw locked(lockMinutes);
  }
  // Past the limit, a parallel attempt has used the last try: lock without checking.
  if (fails > maxFails || !(await bcrypt.compare(input.password, user.passwordHash))) {
    const lock = fails >= maxFails;
    await db().$transaction(async (tx) => {
      // The count is already claimed above; writing it back could undo a parallel claim.
      if (lock)
        await tx.user.update({
          where: { id: user.id },
          data: { failedLoginCount: 0, lockedUntil: new Date(Date.now() + lockMinutes * 60_000) },
        });
      await writeAudit(tx, failMeta, {
        action: 'login_failed',
        entity: 'auth',
        entityId: user.id,
        newValue: { attempt: fails },
      });
      if (lock) {
        await writeAudit(tx, failMeta, {
          action: 'lockout',
          entity: 'user',
          entityId: user.id,
          newValue: { minutes: lockMinutes },
        });
      }
    });
    if (lock) throw locked(lockMinutes);
    throw AppError.unauthorized(INVALID, 'INVALID_CREDENTIALS');
  }

  if (!user.active || !user.role.active) {
    await writeAudit(db(), failMeta, {
      action: 'login_failed',
      entity: 'auth',
      entityId: user.id,
      newValue: { reason: 'inactive' },
    });
    throw AppError.unauthorized(
      'This account is not active. Contact your administrator',
      'ACCOUNT_INACTIVE',
    );
  }

  const updated = await db().user.update({
    where: { id: user.id },
    data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    include: userInclude,
  });
  const tokens = await issue(updated, meta);
  await writeAudit(
    db(),
    { ...meta, userId: user.id, username: user.username },
    { action: 'login', entity: 'auth', entityId: user.id },
  );
  return tokens;
};

/** Exchanges a refresh token for a new access token and rotates the refresh token. */
export const refresh = async (token: string | undefined): Promise<IssuedTokens> => {
  if (!token) throw AppError.unauthorized('Please log in', 'NO_SESSION');
  const session = await db().session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { include: userInclude } },
  });
  const now = Date.now();
  if (!session || session.revokedAt || session.expiresAt.getTime() <= now) {
    throw AppError.unauthorized('Your session has ended. Please log in again', 'SESSION_ENDED');
  }
  const idleMs = (await getSetting('session.idleMinutes')) * 60_000;
  if (now - session.lastActivityAt.getTime() > idleMs) {
    await db().session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    throw AppError.unauthorized('You were logged out after a period of inactivity', 'SESSION_IDLE');
  }
  const { user } = session;
  if (!user.active || !user.role.active)
    throw AppError.unauthorized('This account is not active', 'ACCOUNT_INACTIVE');

  const next = newRefreshToken();
  await db().session.update({
    where: { id: session.id },
    data: { tokenHash: next.hash, lastActivityAt: new Date() },
  });
  return {
    accessToken: await signAccessToken({ sub: user.id, sid: session.id }),
    expiresIn: env().ACCESS_TOKEN_TTL,
    user: toAuthUser(user),
    refreshToken: next.token,
    refreshExpiresAt: session.expiresAt,
  };
};

export const logout = async (sessionId: string, meta: AuditMeta) => {
  await db().session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await writeAudit(db(), meta, { action: 'logout', entity: 'auth', entityId: meta.userId });
};

export const me = async (userId: string): Promise<AuthUser> => {
  const user = await db().user.findUnique({ where: { id: userId }, include: userInclude });
  if (!user) throw AppError.unauthorized();
  return toAuthUser(user);
};

/** FR-USR-06: users change their own password; their other sessions end. */
export const changePassword = async (
  userId: string,
  sessionId: string,
  input: ChangePasswordInput,
  meta: AuditMeta,
) => {
  const user = await db().user.findUnique({ where: { id: userId } });
  if (!user) throw AppError.unauthorized();
  if (!(await bcrypt.compare(input.currentPassword, user.passwordHash))) {
    throw AppError.badRequest('Current password is incorrect', 'WRONG_PASSWORD');
  }
  const passwordHash = await bcrypt.hash(input.newPassword, env().BCRYPT_ROUNDS);
  await db().$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash, passwordChangedAt: new Date() },
    });
    await tx.session.updateMany({
      where: { userId, revokedAt: null, NOT: { id: sessionId } },
      data: { revokedAt: new Date() },
    });
    await writeAudit(tx, meta, { action: 'password_change', entity: 'user', entityId: userId });
  });
};
