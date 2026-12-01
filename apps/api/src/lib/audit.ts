import type { Request } from 'express';
import type { AuditAction } from '@jb/contracts';
import type { Prisma } from '@jb/db';
import type { Db } from './prisma';

export interface AuditMeta {
  userId: string | null;
  username: string | null;
  ip: string | null;
  userAgent: string | null;
}

export interface AuditEntry {
  action: AuditAction;
  entity: string;
  entityId?: string | null;
  oldValue?: unknown;
  newValue?: unknown;
}

/** Who is acting, taken from the request (FR-AUD-01: user, time, IP). */
export const auditMeta = (req: Request): AuditMeta => ({
  userId: req.auth?.userId ?? null,
  username: req.auth?.username ?? null,
  ip: req.ip ?? null,
  userAgent: req.get('user-agent')?.slice(0, 300) ?? null,
});

const json = (v: unknown): Prisma.InputJsonValue | undefined =>
  v === undefined || v === null
    ? undefined
    : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue);

/** Appends one audit row. Pass the transaction client so the log commits with the change. */
export const writeAudit = async (client: Db, meta: AuditMeta, entry: AuditEntry): Promise<void> => {
  await client.auditLog.create({
    data: {
      ...meta,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      oldValue: json(entry.oldValue),
      newValue: json(entry.newValue),
    },
  });
};
