import { z } from 'zod';
import { partialWithoutDefaults } from './common';
import { ACTIONS, MODULES, permissionKey, type PermissionKey } from './permissions';

const permissionKeySchema = z.string().refine((v): v is PermissionKey => {
  const [m, a] = v.split(':');
  return (
    (MODULES as readonly string[]).includes(m ?? '') &&
    (ACTIONS as readonly string[]).includes(a ?? '')
  );
}, 'Unknown permission');

/** FR-USR-03. */
export const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300).nullable().optional(),
  restrictToOwnKitchen: z.boolean().default(false),
  permissions: z.array(permissionKeySchema).default([]),
});
export type CreateRoleInput = z.input<typeof createRoleSchema>;

export const updateRoleSchema = partialWithoutDefaults(createRoleSchema).extend({
  active: z.boolean().optional(),
});
export type UpdateRoleInput = z.input<typeof updateRoleSchema>;

export interface RoleDto {
  id: string;
  code: string | null;
  name: string;
  description: string | null;
  isSystem: boolean;
  restrictToOwnKitchen: boolean;
  active: boolean;
  permissions: PermissionKey[];
  userCount: number;
}

export { permissionKey };
