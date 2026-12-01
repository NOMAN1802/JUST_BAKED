import { Router } from 'express';
import { auditListQuerySchema, type AuditLogDto } from '@jb/contracts';
import type { Prisma } from '@jb/db';
import { ok, pageMeta, parse } from '../../lib/http';
import { db } from '../../lib/prisma';
import { authorize } from '../../middlewares/authorize';

/** FR-AUD-02: read-only audit log with filters. There are deliberately no write routes. */
export const auditRouter = Router();

const DHAKA = '+06:00';

auditRouter.get('/', authorize('auditLog', 'view'), async (req, res) => {
  const q = parse(auditListQuerySchema, req.query);
  const createdAt: Prisma.DateTimeFilter = {};
  if (q.from) createdAt.gte = new Date(`${q.from}T00:00:00${DHAKA}`);
  if (q.to) createdAt.lt = new Date(new Date(`${q.to}T00:00:00${DHAKA}`).getTime() + 86_400_000);

  const where: Prisma.AuditLogWhereInput = {
    ...(q.userId ? { userId: q.userId } : {}),
    ...(q.entity ? { entity: q.entity } : {}),
    ...(q.entityId ? { entityId: q.entityId } : {}),
    ...(q.action ? { action: q.action } : {}),
    ...(q.from || q.to ? { createdAt } : {}),
    ...(q.search
      ? {
          OR: [
            { username: { contains: q.search, mode: 'insensitive' } },
            { entity: { contains: q.search, mode: 'insensitive' } },
            { entityId: { contains: q.search } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    db().auditLog.findMany({
      where,
      orderBy: { id: 'desc' },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    db().auditLog.count({ where }),
  ]);
  const data: AuditLogDto[] = rows.map((r) => ({
    id: r.id.toString(),
    userId: r.userId,
    username: r.username,
    action: r.action,
    entity: r.entity,
    entityId: r.entityId,
    oldValue: r.oldValue,
    newValue: r.newValue,
    ip: r.ip,
    createdAt: r.createdAt.toISOString(),
  }));
  ok(res, data, { meta: pageMeta(q.page, q.limit, total) });
});
