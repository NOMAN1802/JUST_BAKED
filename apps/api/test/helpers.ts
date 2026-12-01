import bcrypt from 'bcryptjs';
import request from 'supertest';
import { SYSTEM_ROLES, type SystemRole } from '@jb/contracts';
import { seedReferenceData } from '@jb/db';
import { createApp } from '../src/app';
import { db } from '../src/lib/prisma';

export const app = createApp({ CORS_ORIGIN: 'http://localhost:5173', TRUST_PROXY: false });
export const api = () => request(app);

/** A throwaway password used only by these tests. */
export const PASSWORD = 'Test-pass-123';

/** Empties every table in the TEST database and reseeds reference data. */
export const resetDb = async () => {
  const tables = await db().$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db().$executeRawUnsafe(
    `TRUNCATE ${tables.map((t) => `"public"."${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
  return seedReferenceData(db());
};

export const createUser = async (
  username: string,
  roleCode: SystemRole = SYSTEM_ROLES.admin,
  extra: { email?: string; active?: boolean; kitchenId?: string } = {},
) => {
  const role = await db().role.findUniqueOrThrow({ where: { code: roleCode } });
  return db().user.create({
    data: {
      name: username,
      username,
      email: extra.email ?? null,
      active: extra.active ?? true,
      kitchenId: extra.kitchenId ?? null,
      roleId: role.id,
      passwordHash: await bcrypt.hash(PASSWORD, 4),
    },
  });
};

export const loginAs = async (login: string, password = PASSWORD) => {
  const res = await api().post('/api/v1/auth/login').send({ login, password });
  if (res.status !== 200)
    throw new Error(`login ${login} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return {
    token: res.body.data.accessToken as string,
    cookies: res.headers['set-cookie'] as unknown as string[],
    body: res.body,
  };
};

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
