import { beforeEach, describe, expect, it } from 'vitest';
import { SYSTEM_ROLES } from '@jb/contracts';
import { db } from '../src/lib/prisma';
import { resetRateLimits } from '../src/middlewares/rateLimit';
import { api, bearer, createUser, loginAs, PASSWORD, resetDb } from './helpers';

const wrongLogin = (login: string) =>
  api().post('/api/v1/auth/login').send({ login, password: 'Wrong-pass-1' });

describe('auth (FR-USR-06, FR-USR-07)', () => {
  beforeEach(async () => {
    resetRateLimits();
    await resetDb();
    await createUser('admin', SYSTEM_ROLES.admin, { email: 'admin@justbaked.test' });
  });

  it('health is public; everything else needs a login', async () => {
    expect((await api().get('/api/v1/health')).status).toBe(200);
    const res = await api().get('/api/v1/users');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect((await api().get('/api/v1/users').set(bearer('forged.token.value'))).status).toBe(401);
    expect((await api().get('/api/v1/nope')).status).toBe(401);
  });

  it('logs in with username or email (case-insensitive) and returns the user with permissions', async () => {
    const byName = await loginAs('ADMIN');
    expect(byName.body.data.user.username).toBe('admin');
    expect(byName.body.data.user.permissions).toContain('users:create');
    expect(byName.cookies.join(';')).toMatch(/jb_rt=.*HttpOnly/i);

    await loginAs('Admin@JustBaked.test');
    const me = await api().get('/api/v1/auth/me').set(bearer(byName.token));
    expect(me.status).toBe(200);
    expect(me.body.data.role.code).toBe('admin');
  });

  it('gives the same message for an unknown user and a wrong password', async () => {
    const unknown = await wrongLogin('nobody');
    const wrong = await wrongLogin('admin');
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.message).toBe(wrong.body.message);
  });

  it('locks the account for 15 minutes after 5 failed logins, then lets the user back in', async () => {
    for (let i = 1; i <= 4; i++) expect((await wrongLogin('admin')).status).toBe(401);
    const fifth = await wrongLogin('admin');
    expect(fifth.status).toBe(423);
    expect(fifth.body.code).toBe('ACCOUNT_LOCKED');

    // Even the right password is refused while locked.
    const locked = await api()
      .post('/api/v1/auth/login')
      .send({ login: 'admin', password: PASSWORD });
    expect(locked.status).toBe(423);

    const user = await db().user.findUniqueOrThrow({ where: { username: 'admin' } });
    const minutes = (user.lockedUntil!.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThanOrEqual(15);
    expect(await db().auditLog.count({ where: { action: 'lockout', entityId: user.id } })).toBe(1);

    await db().user.update({
      where: { id: user.id },
      data: { lockedUntil: new Date(Date.now() - 1000) },
    });
    await loginAs('admin');
  });

  it('FR-USR-06: parallel wrong passwords cannot get past the 5-attempt limit', async () => {
    const res = await Promise.all(Array.from({ length: 12 }, () => wrongLogin('admin')));
    const statuses = res.map((r) => r.status);
    // Only the first four claimed attempts are plain failures; every other one is a lockout.
    expect(statuses.filter((s) => s === 401)).toHaveLength(4);
    expect(statuses.filter((s) => s === 423)).toHaveLength(8);
    const user = await db().user.findUniqueOrThrow({ where: { username: 'admin' } });
    expect(user.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  });

  it('NFR-05: blocks an IP after 20 failed logins, even for the right password', async () => {
    for (let i = 0; i < 20; i++) expect((await wrongLogin(`nobody${i}`)).status).toBe(401);
    const blocked = await api()
      .post('/api/v1/auth/login')
      .send({ login: 'admin', password: PASSWORD });
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('TOO_MANY_ATTEMPTS');
    expect(blocked.headers['retry-after']).toBeDefined();
    resetRateLimits();
    await loginAs('admin');
  });

  it('NFR-05: refuses oversized login fields and request bodies', async () => {
    const long = await api()
      .post('/api/v1/auth/login')
      .send({ login: 'admin', password: 'x'.repeat(129) });
    expect(long.status).toBe(400);
    const { token } = await loginAs('admin');
    const big = await api()
      .post('/api/v1/purchases')
      .set(bearer(token))
      .send({ note: 'x'.repeat(1_100_000) });
    expect(big.status).toBe(413);
    // A sales file may be larger (FR-SAL-02): it reaches validation instead of 413.
    const file = await api()
      .post('/api/v1/sales/import/preview')
      .set(bearer(token))
      .send({ fileName: 'a.csv', content: 'x'.repeat(1_100_000) });
    expect(file.status).not.toBe(413);
  });

  it('resets the failed-login count after a successful login', async () => {
    for (let i = 0; i < 4; i++) await wrongLogin('admin');
    await loginAs('admin');
    for (let i = 0; i < 4; i++) expect((await wrongLogin('admin')).status).toBe(401);
  });

  it('refuses deactivated users', async () => {
    await createUser('gone', SYSTEM_ROLES.manager, { active: false });
    const res = await api().post('/api/v1/auth/login').send({ login: 'gone', password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('ACCOUNT_INACTIVE');
  });

  it('rotates the refresh token; the old one stops working', async () => {
    const { cookies } = await loginAs('admin');
    const first = await api().post('/api/v1/auth/refresh').set('Cookie', cookies);
    expect(first.status).toBe(200);
    expect(first.body.data.accessToken).toBeTruthy();
    const reused = await api().post('/api/v1/auth/refresh').set('Cookie', cookies);
    expect(reused.status).toBe(401);
  });

  it('logout ends the session for the access token too', async () => {
    const { token } = await loginAs('admin');
    expect((await api().post('/api/v1/auth/logout').set(bearer(token))).status).toBe(200);
    const after = await api().get('/api/v1/auth/me').set(bearer(token));
    expect(after.status).toBe(401);
    expect(after.body.code).toBe('SESSION_ENDED');
  });

  it('expires a session after 30 idle minutes', async () => {
    const { token } = await loginAs('admin');
    await db().session.updateMany({ data: { lastActivityAt: new Date(Date.now() - 31 * 60_000) } });
    const res = await api().get('/api/v1/auth/me').set(bearer(token));
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('SESSION_IDLE');
  });

  it('honours a changed idle-timeout setting', async () => {
    await db().setting.update({ where: { key: 'session.idleMinutes' }, data: { value: 60 } });
    const { token } = await loginAs('admin');
    await db().session.updateMany({ data: { lastActivityAt: new Date(Date.now() - 31 * 60_000) } });
    expect((await api().get('/api/v1/auth/me').set(bearer(token))).status).toBe(200);
  });

  it('changes the password and ends the user’s other sessions', async () => {
    const other = await loginAs('admin');
    const { token } = await loginAs('admin');
    const change = (currentPassword: string, newPassword: string) =>
      api()
        .post('/api/v1/auth/change-password')
        .set(bearer(token))
        .send({ currentPassword, newPassword });

    expect((await change('nope', 'Brand-new-9')).status).toBe(400);
    expect((await change(PASSWORD, 'short')).status).toBe(400);
    expect((await change(PASSWORD, 'Brand-new-9')).status).toBe(200);

    expect((await api().get('/api/v1/auth/me').set(bearer(other.token))).status).toBe(401);
    expect((await api().get('/api/v1/auth/me').set(bearer(token))).status).toBe(200);
    await loginAs('admin', 'Brand-new-9');
  });

  it('logs logins and failures to the audit log with the IP', async () => {
    await wrongLogin('admin');
    await loginAs('admin');
    const rows = await db().auditLog.findMany({
      where: { entity: 'auth' },
      orderBy: { id: 'asc' },
    });
    expect(rows.map((r) => r.action)).toEqual(['login_failed', 'login']);
    expect(rows[1]?.ip).toBeTruthy();
  });
});
