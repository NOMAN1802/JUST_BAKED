import { expect, test as base, type Page } from '@playwright/test';
import bcrypt from 'bcryptjs';
import { SYSTEM_ROLES, type SystemRole } from '@jb/contracts';
import { createPrismaClient, seedReferenceData, type PrismaClient } from '@jb/db';
import { API_URL, E2E_DB_URL, PASSWORD, WEB_URL } from './env';

let prisma: PrismaClient | undefined;
/** Direct access to the e2e database, for arranging master data and checking results. */
export const db = () => (prisma ??= createPrismaClient(E2E_DB_URL));

/** The four built-in roles of SRS 4.12, one user each. */
export const USERS = {
  admin: SYSTEM_ROLES.admin,
  boss: SYSTEM_ROLES.manager,
  store: SYSTEM_ROLES.storeKeeper,
  cook: SYSTEM_ROLES.kitchenStaff,
} as const satisfies Record<string, SystemRole>;
export type Username = keyof typeof USERS;

export type Reference = Awaited<ReturnType<typeof seedReferenceData>>;

/** Empties every table, reseeds reference data and creates the four test users. */
export const resetData = async (): Promise<Reference> => {
  const tables = await db().$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db().$executeRawUnsafe(
    `TRUNCATE ${tables.map((t) => `"public"."${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
  const ref = await seedReferenceData(db());
  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  for (const [username, code] of Object.entries(USERS)) {
    const role = await db().role.findUniqueOrThrow({ where: { code } });
    await db().user.create({
      data: {
        name: username,
        username,
        roleId: role.id,
        passwordHash,
        kitchenId: code === SYSTEM_ROLES.kitchenStaff ? ref.kitchen.id : null,
      },
    });
  }
  return ref;
};

/** A signed-in REST client, for arranging documents through the real business rules. */
export class Api {
  private constructor(private readonly token: string) {}

  static async as(username: Username): Promise<Api> {
    const res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ login: username, password: PASSWORD }),
    });
    const body = (await res.json()) as { data?: { accessToken: string } };
    if (!res.ok || !body.data) throw new Error(`API login as ${username} failed: ${res.status}`);
    return new Api(body.data.accessToken);
  }

  async req<T = Record<string, unknown>>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json()) as { success?: boolean; data?: T };
    if (!res.ok || json.success === false)
      throw new Error(`${method} ${path} failed: ${res.status} ${JSON.stringify(json)}`);
    return json.data as T;
  }

  get = <T = Record<string, unknown>>(path: string) => this.req<T>('GET', path);
  post = <T = Record<string, unknown>>(path: string, body: unknown = {}) =>
    this.req<T>('POST', path, body);
}

/** Signs in through the login screen and waits for the app shell. */
export const loginAs = async (page: Page, username: Username) => {
  await page.goto('/login');
  await page.getByLabel('Username or email').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login/);
};

/** The value of a StatCard (the <p> after its label), found by its label. */
export const stat = (page: Page, label: string) =>
  page.getByText(label, { exact: true }).locator('xpath=ancestor::div[2]/p').first();

/**
 * Each test starts from an empty database with reference data and the four users.
 * `signIn(user)` opens a separate browser session for that user, so several roles can act in one
 * test (the cook sends, the Manager approves).
 */
export const test = base.extend<{ ref: Reference; signIn: (user: Username) => Promise<Page> }>({
  ref: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      await use(await resetData());
    },
    { auto: true },
  ],
  signIn: async ({ browser }, use) => {
    const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    await use(async (user) => {
      const context = await browser.newContext({
        baseURL: WEB_URL,
        locale: 'en-GB',
        timezoneId: 'Asia/Dhaka',
        viewport: { width: 1366, height: 900 },
      });
      contexts.push(context);
      const page = await context.newPage();
      await loginAs(page, user);
      return page;
    });
    for (const c of contexts) await c.close();
  },
});

export { expect };
