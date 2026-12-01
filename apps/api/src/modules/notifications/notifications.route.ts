import { Router } from 'express';
import {
  NOTIFICATION_TYPE_KEYS,
  notificationRulesSchema,
  type NotificationDto,
  type NotificationType,
} from '@jb/contracts';
import { auditMeta, writeAudit } from '../../lib/audit';
import { idParam, ok, parse } from '../../lib/http';
import { db } from '../../lib/prisma';
import { authorize } from '../../middlewares/authorize';

/** FR-NTF-01: the signed-in user's notification bell. FR-NTF-02: routing rules (Admin). */
export const notificationsRouter = Router();

notificationsRouter.get('/', async (req, res) => {
  const userId = req.auth!.userId;
  const unreadOnly = req.query.unread === 'true';
  const [rows, unread] = await Promise.all([
    db().notification.findMany({
      where: { userId, ...(unreadOnly ? { readAt: null } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    db().notification.count({ where: { userId, readAt: null } }),
  ]);
  const data: NotificationDto[] = rows.map((n) => ({
    id: n.id,
    type: n.type as NotificationType,
    title: n.title,
    body: n.body,
    link: n.link,
    readAt: n.readAt?.toISOString() ?? null,
    createdAt: n.createdAt.toISOString(),
  }));
  res.json({ success: true, data, unread });
});

notificationsRouter.post('/read-all', async (req, res) => {
  await db().notification.updateMany({
    where: { userId: req.auth!.userId, readAt: null },
    data: { readAt: new Date() },
  });
  ok(res, null);
});

notificationsRouter.get('/rules', authorize('settings', 'view'), async (_req, res) => {
  const rules = await db().notificationRule.findMany();
  ok(
    res,
    Object.fromEntries(
      NOTIFICATION_TYPE_KEYS.map((t) => [
        t,
        rules.filter((r) => r.type === t).map((r) => r.roleId),
      ]),
    ),
  );
});

notificationsRouter.put('/rules', authorize('settings', 'edit'), async (req, res) => {
  const rules = parse(notificationRulesSchema, req.body);
  await db().$transaction(async (tx) => {
    const before = await tx.notificationRule.findMany();
    for (const [type, roleIds] of Object.entries(rules)) {
      await tx.notificationRule.deleteMany({ where: { type } });
      await tx.notificationRule.createMany({
        data: [...new Set(roleIds)].map((roleId) => ({ type, roleId })),
      });
    }
    await writeAudit(tx, auditMeta(req), {
      action: 'update',
      entity: 'notification_rules',
      oldValue: before.map((r) => `${r.type}:${r.roleId}`),
      newValue: rules,
    });
  });
  ok(res, rules, { message: 'Notification settings saved' });
});

notificationsRouter.post('/:id/read', async (req, res) => {
  await db().notification.updateMany({
    where: { id: idParam(req), userId: req.auth!.userId },
    data: { readAt: new Date() },
  });
  ok(res, null);
});
