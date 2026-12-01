import { z } from 'zod';
import { SYSTEM_ROLES } from './permissions';

/** FR-NTF-01 events and who receives them by default (FR-NTF-02). */
export const NOTIFICATION_TYPES = {
  low_stock: {
    label: 'Low stock',
    defaultRoles: [SYSTEM_ROLES.admin, SYSTEM_ROLES.manager, SYSTEM_ROLES.storeKeeper],
  },
  out_of_stock: {
    label: 'Out of stock',
    defaultRoles: [SYSTEM_ROLES.admin, SYSTEM_ROLES.manager, SYSTEM_ROLES.storeKeeper],
  },
  approval_requested: {
    label: 'Approval requests',
    defaultRoles: [SYSTEM_ROLES.admin, SYSTEM_ROLES.manager],
  },
  approval_result: {
    label: 'Approval results (to the person who submitted)',
    defaultRoles: [
      SYSTEM_ROLES.admin,
      SYSTEM_ROLES.manager,
      SYSTEM_ROLES.storeKeeper,
      SYSTEM_ROLES.kitchenStaff,
    ],
  },
  import_failed: {
    label: 'Failed sales imports',
    defaultRoles: [SYSTEM_ROLES.admin, SYSTEM_ROLES.manager],
  },
  unmapped_items: {
    label: 'Unmapped sales items',
    defaultRoles: [SYSTEM_ROLES.admin, SYSTEM_ROLES.manager],
  },
} as const;
export type NotificationType = keyof typeof NOTIFICATION_TYPES;
export const NOTIFICATION_TYPE_KEYS = Object.keys(NOTIFICATION_TYPES) as NotificationType[];

export interface NotificationDto {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

/** Role ids per notification type. */
export const notificationRulesSchema = z.partialRecord(
  z.enum(NOTIFICATION_TYPE_KEYS),
  z.array(z.uuid()),
);
export type NotificationRules = z.infer<typeof notificationRulesSchema>;
