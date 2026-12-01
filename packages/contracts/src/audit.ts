import { z } from 'zod';
import { paginationQuerySchema } from './common';

/** FR-AUD-01: what gets logged. */
export const AUDIT_ACTIONS = [
  'create',
  'update',
  'approve',
  'reject',
  'reverse',
  'delete',
  'deactivate',
  'login',
  'login_failed',
  'logout',
  'lockout',
  'password_change',
  'password_reset',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const auditListQuerySchema = paginationQuerySchema.extend({
  userId: z.uuid().optional(),
  entity: z.string().optional(),
  entityId: z.string().optional(),
  action: z.enum(AUDIT_ACTIONS).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
export type AuditListQuery = z.input<typeof auditListQuerySchema>;

export interface AuditLogDto {
  id: string;
  userId: string | null;
  username: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  oldValue: unknown;
  newValue: unknown;
  ip: string | null;
  createdAt: string;
}
