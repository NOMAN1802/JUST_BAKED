import { beforeEach, describe, expect, it } from 'vitest';
import { SYSTEM_ROLES } from '@jb/contracts';
import { db } from '../src/lib/prisma';
import { api, bearer, createUser, loginAs, PASSWORD, resetDb } from './helpers';

let admin: string;
let kitchenId: string;

const roleId = async (code: string) => (await db().role.findUniqueOrThrow({ where: { code } })).id;

beforeEach(async () => {
  const { kitchen } = await resetDb();
  kitchenId = kitchen.id;
  await createUser('admin');
  admin = (await loginAs('admin')).token;
});

describe('permissions are checked on the server (NFR-05)', () => {
  it('AT-12: kitchen staff opening Reports → access denied', async () => {
    await createUser('cook', SYSTEM_ROLES.kitchenStaff, { kitchenId });
    const { token } = await loginAs('cook');
    const res = await api().get('/api/v1/reports').set(bearer(token));
    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('store keeper, manager and admin can open Reports', async () => {
    await createUser('store', SYSTEM_ROLES.storeKeeper);
    await createUser('boss', SYSTEM_ROLES.manager);
    for (const token of [admin, (await loginAs('store')).token, (await loginAs('boss')).token]) {
      expect((await api().get('/api/v1/reports').set(bearer(token))).status).toBe(200);
    }
  });

  it('Costing follows the report categories (SRS 4.12): breakdown is costing, variance is production', async () => {
    await createUser('store', SYSTEM_ROLES.storeKeeper);
    await createUser('boss', SYSTEM_ROLES.manager);
    const store = (await loginAs('store')).token;
    const boss = (await loginAs('boss')).token;
    const today = new Date().toISOString().slice(0, 10);
    const breakdown = `/api/v1/costing/breakdown?from=${today}&to=${today}`;
    const variance = `/api/v1/costing/variance?from=${today}&to=${today}`;
    const monthEnd = '/api/v1/costing/month-end';
    const status = async (url: string, token: string) =>
      (await api().get(url).set(bearer(token))).status;

    for (const url of [breakdown, variance, monthEnd]) expect(await status(url, admin)).toBe(200);
    // The Store keeper sees stock reports only: nothing in Costing.
    for (const url of [breakdown, variance, monthEnd]) expect(await status(url, store)).toBe(403);
    // The Manager sees production reports (variance) but not costing (breakdown, month end).
    expect(await status(variance, boss)).toBe(200);
    expect(await status(breakdown, boss)).toBe(403);
    expect(await status(monthEnd, boss)).toBe(403);
  });

  it('a custom role sees a Costing tab when it holds that category’s module', async () => {
    const made = await api()
      .post('/api/v1/roles')
      .set(bearer(admin))
      .send({ name: 'Costing clerk', permissions: ['reports:view', 'dashboard:view'] });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    await api()
      .post('/api/v1/users')
      .set(bearer(admin))
      .send({ name: 'Clerk', username: 'clerk', roleId: made.body.data.id, password: PASSWORD });
    const { token } = await loginAs('clerk');
    const today = new Date().toISOString().slice(0, 10);
    const get = (url: string) => api().get(url).set(bearer(token));
    expect((await get(`/api/v1/costing/breakdown?from=${today}&to=${today}`)).status).toBe(200);
    expect((await get(`/api/v1/costing/variance?from=${today}&to=${today}`)).status).toBe(403);
  });

  it('only the Admin manages users, roles and the audit log (SRS 4.12)', async () => {
    await createUser('boss', SYSTEM_ROLES.manager);
    const { token } = await loginAs('boss');
    expect((await api().get('/api/v1/users').set(bearer(token))).status).toBe(403);
    expect((await api().post('/api/v1/roles').set(bearer(token)).send({ name: 'X' })).status).toBe(
      403,
    );
    expect((await api().get('/api/v1/audit-logs').set(bearer(token))).status).toBe(403);
  });

  it('kitchen staff carry their kitchen restriction (FR-USR-04)', async () => {
    await createUser('cook', SYSTEM_ROLES.kitchenStaff, { kitchenId });
    const me = await api()
      .get('/api/v1/auth/me')
      .set(bearer((await loginAs('cook')).token));
    expect(me.body.data.role.restrictToOwnKitchen).toBe(true);
    expect(me.body.data.kitchenId).toBe(kitchenId);
    expect(me.body.data.permissions).toEqual(
      expect.arrayContaining(['production:create', 'recipes:view']),
    );
    expect(me.body.data.permissions).not.toContain('reports:view');
  });
});

describe('users (FR-USR-01, FR-USR-05)', () => {
  const newUser = async () => ({
    name: 'Rahim Store',
    username: 'Rahim',
    email: 'Rahim@JustBaked.test',
    phone: '01700000000',
    roleId: await roleId(SYSTEM_ROLES.storeKeeper),
    password: 'Store-pass-1',
  });

  it('creates a user who can then log in, and audits it without the password hash', async () => {
    const res = await api()
      .post('/api/v1/users')
      .set(bearer(admin))
      .send(await newUser());
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      username: 'rahim',
      email: 'rahim@justbaked.test',
      active: true,
    });
    expect(res.body.data).not.toHaveProperty('passwordHash');

    await loginAs('rahim', 'Store-pass-1');
    const audit = await db().auditLog.findFirstOrThrow({
      where: { entity: 'user', action: 'create' },
    });
    expect(JSON.stringify(audit.newValue)).not.toContain('passwordHash');
    expect(audit.username).toBe('admin');
  });

  it('rejects duplicates and bad input with clear errors', async () => {
    await api()
      .post('/api/v1/users')
      .set(bearer(admin))
      .send(await newUser());
    const dup = await api()
      .post('/api/v1/users')
      .set(bearer(admin))
      .send(await newUser());
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('USERNAME_TAKEN');

    const bad = await api()
      .post('/api/v1/users')
      .set(bearer(admin))
      .send({ name: '', username: 'a', roleId: 'x', password: '1' });
    expect(bad.status).toBe(400);
    expect(bad.body.errors.map((e: { path: string }) => e.path)).toEqual(
      expect.arrayContaining(['name', 'username', 'roleId', 'password']),
    );
  });

  it('lists and searches users', async () => {
    await api()
      .post('/api/v1/users')
      .set(bearer(admin))
      .send(await newUser());
    const res = await api().get('/api/v1/users?search=rahim').set(bearer(admin));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta).toMatchObject({ total: 1, page: 1 });
    expect((await api().get('/api/v1/users/not-a-uuid').set(bearer(admin))).status).toBe(400);
  });

  it('never removes the last active Admin', async () => {
    const me = await db().user.findUniqueOrThrow({ where: { username: 'admin' } });
    const off = await api()
      .patch(`/api/v1/users/${me.id}`)
      .set(bearer(admin))
      .send({ active: false });
    expect(off.status).toBe(409);
    expect(off.body.code).toBe('LAST_ADMIN');
    const demote = await api()
      .patch(`/api/v1/users/${me.id}`)
      .set(bearer(admin))
      .send({ roleId: await roleId(SYSTEM_ROLES.manager) });
    expect(demote.status).toBe(409);

    await createUser('admin2');
    expect(
      (await api().patch(`/api/v1/users/${me.id}`).set(bearer(admin)).send({ active: false }))
        .status,
    ).toBe(200);
  });

  it('deactivating a user ends their sessions at once', async () => {
    const cook = await createUser('cook', SYSTEM_ROLES.kitchenStaff, { kitchenId });
    const { token } = await loginAs('cook');
    await api().patch(`/api/v1/users/${cook.id}`).set(bearer(admin)).send({ active: false });
    expect((await api().get('/api/v1/auth/me').set(bearer(token))).status).toBe(401);
    const audit = await db().auditLog.findFirst({
      where: { entityId: cook.id, action: 'deactivate' },
    });
    expect(audit).not.toBeNull();
  });

  it('Admin resets a password, which also unlocks the account', async () => {
    const cook = await createUser('cook', SYSTEM_ROLES.kitchenStaff);
    await db().user.update({
      where: { id: cook.id },
      data: { lockedUntil: new Date(Date.now() + 600_000) },
    });
    const res = await api()
      .post(`/api/v1/users/${cook.id}/reset-password`)
      .set(bearer(admin))
      .send({ newPassword: 'Reset-pass-2' });
    expect(res.status).toBe(200);
    await loginAs('cook', 'Reset-pass-2');
    await expect(loginAs('cook', PASSWORD)).rejects.toThrow();
  });
});

describe('roles (FR-USR-02, FR-USR-03, FR-USR-05)', () => {
  it('seeds the four roles with the SRS 4.12 matrix', async () => {
    const res = await api().get('/api/v1/roles').set(bearer(admin));
    const byCode = Object.fromEntries(res.body.data.map((r: { code: string }) => [r.code, r]));
    expect(Object.keys(byCode).sort()).toEqual([
      'admin',
      'kitchen_staff',
      'manager',
      'store_keeper',
    ]);
    expect(byCode.manager.permissions).toContain('purchases:approve');
    expect(byCode.manager.permissions).not.toContain('purchases:create');
    expect(byCode.store_keeper.permissions).toContain('purchases:create');
    expect(byCode.store_keeper.permissions).not.toContain('purchases:approve');
  });

  it('the Admin role cannot be changed and built-in roles cannot be deleted', async () => {
    const adminRole = await roleId(SYSTEM_ROLES.admin);
    const edit = await api()
      .patch(`/api/v1/roles/${adminRole}`)
      .set(bearer(admin))
      .send({ permissions: [] });
    expect(edit.status).toBe(400);
    expect(edit.body.code).toBe('ADMIN_ROLE_LOCKED');
    const del = await api()
      .delete(`/api/v1/roles/${await roleId(SYSTEM_ROLES.manager)}`)
      .set(bearer(admin));
    expect(del.status).toBe(400);
  });

  it('a custom role grants exactly its permissions, and edits apply on the next request', async () => {
    const created = await api()
      .post('/api/v1/roles')
      .set(bearer(admin))
      .send({ name: 'Auditor', permissions: ['reports:view'] });
    expect(created.status).toBe(201);
    const auditorRole = created.body.data.id as string;

    await api()
      .post('/api/v1/users')
      .set(bearer(admin))
      .send({ name: 'Aud', username: 'aud', roleId: auditorRole, password: 'Audit-pass-1' });
    const { token } = await loginAs('aud', 'Audit-pass-1');
    expect((await api().get('/api/v1/reports').set(bearer(token))).status).toBe(200);
    expect((await api().get('/api/v1/audit-logs').set(bearer(token))).status).toBe(403);

    const bad = await api()
      .patch(`/api/v1/roles/${auditorRole}`)
      .set(bearer(admin))
      .send({ permissions: ['nonsense:fly'] });
    expect(bad.status).toBe(400);

    await api()
      .patch(`/api/v1/roles/${auditorRole}`)
      .set(bearer(admin))
      .send({ permissions: ['auditLog:view'] });
    expect((await api().get('/api/v1/reports').set(bearer(token))).status).toBe(403);
    expect((await api().get('/api/v1/audit-logs').set(bearer(token))).status).toBe(200);

    const inUse = await api().delete(`/api/v1/roles/${auditorRole}`).set(bearer(admin));
    expect(inUse.status).toBe(409);
  });

  it('renaming a role keeps its permissions and kitchen restriction (no defaults on update)', async () => {
    const kitchenRole = await roleId(SYSTEM_ROLES.kitchenStaff);
    const res = await api()
      .patch(`/api/v1/roles/${kitchenRole}`)
      .set(bearer(admin))
      .send({ name: 'Kitchen team' });
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Kitchen team');
    expect(res.body.data.restrictToOwnKitchen).toBe(true);
    expect(res.body.data.permissions).toEqual(expect.arrayContaining(['production:create']));
  });
});

describe('audit log (FR-AUD-01, FR-AUD-02, NFR-12)', () => {
  it('lists entries newest first and filters by action', async () => {
    await api().post('/api/v1/roles').set(bearer(admin)).send({ name: 'Temp', permissions: [] });
    const all = await api().get('/api/v1/audit-logs').set(bearer(admin));
    expect(all.status).toBe(200);
    expect(all.body.data[0]).toMatchObject({ action: 'create', entity: 'role', username: 'admin' });

    const logins = await api().get('/api/v1/audit-logs?action=login').set(bearer(admin));
    expect(logins.body.data.every((r: { action: string }) => r.action === 'login')).toBe(true);
  });

  it('cannot be edited or deleted, even directly in the database', async () => {
    await expect(db().$executeRaw`UPDATE audit_logs SET action = 'x'`).rejects.toThrow(
      /append-only/,
    );
    await expect(db().$executeRaw`DELETE FROM audit_logs`).rejects.toThrow(/append-only/);
  });
});
