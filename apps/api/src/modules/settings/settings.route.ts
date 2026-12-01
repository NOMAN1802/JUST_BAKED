import { Router } from 'express';
import {
  FIXED_LOCALE_SETTINGS,
  settingsUpdateSchema,
  type Branding,
  type SettingKey,
} from '@jb/contracts';
import type { Prisma } from '@jb/db';
import { auditMeta, writeAudit } from '../../lib/audit';
import { ok, parse } from '../../lib/http';
import { db } from '../../lib/prisma';
import { getAllSettings } from '../../lib/settings';
import { authorize } from '../../middlewares/authorize';

/** FR-SET-11: company, security and business-rule settings. */
export const settingsRouter = Router();

/** Company name and logo for the app shell and reports; any signed-in user. */
settingsRouter.get('/branding', async (_req, res) => {
  const s = await getAllSettings();
  const body: Branding = { companyName: s['company.name'], logo: s['company.logo'] };
  ok(res, body);
});

settingsRouter.get('/', authorize('settings', 'view'), async (_req, res) => {
  ok(res, { values: await getAllSettings(), fixed: FIXED_LOCALE_SETTINGS });
});

/** Logos are large; the audit log records that one changed, not the image itself. */
const forAudit = (key: string, v: unknown) =>
  key === 'company.logo' && typeof v === 'string' ? '[image]' : v;

settingsRouter.patch('/', authorize('settings', 'edit'), async (req, res) => {
  const input = parse(settingsUpdateSchema, req.body);
  const before = await getAllSettings();
  const changed = (Object.keys(input) as SettingKey[]).filter(
    (k) => JSON.stringify(input[k]) !== JSON.stringify(before[k]),
  );
  await db().$transaction(async (tx) => {
    for (const key of changed) {
      const value = input[key] as Prisma.InputJsonValue | null;
      if (value === null) await tx.setting.deleteMany({ where: { key } });
      else
        await tx.setting.upsert({
          where: { key },
          update: { value, updatedById: req.auth!.userId },
          create: { key, value, updatedById: req.auth!.userId },
        });
    }
    if (changed.length) {
      await writeAudit(tx, auditMeta(req), {
        action: 'update',
        entity: 'settings',
        oldValue: Object.fromEntries(changed.map((k) => [k, forAudit(k, before[k])])),
        newValue: Object.fromEntries(changed.map((k) => [k, forAudit(k, input[k])])),
      });
    }
  });
  ok(
    res,
    { values: await getAllSettings(), fixed: FIXED_LOCALE_SETTINGS },
    { message: 'Settings saved' },
  );
});
