import { z } from 'zod';
import { paginationQuerySchema } from './common';
import { passwordSchema } from './auth';

const username = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Username must be at least 3 characters')
  .max(40)
  .regex(/^[a-z0-9._-]+$/, 'Use letters, numbers, dot, dash or underscore');

/** A select value: empty string means "none". */
const optionalUuid = z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional());

const optionalText = z
  .string()
  .trim()
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

/** FR-USR-01. */
export const createUserSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  username,
  email: z
    .email()
    .trim()
    .toLowerCase()
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
  phone: optionalText,
  roleId: z.uuid('Pick a role'),
  branchId: optionalUuid,
  kitchenId: optionalUuid,
  password: passwordSchema,
});
export type CreateUserInput = z.input<typeof createUserSchema>;

export const updateUserSchema = createUserSchema.omit({ password: true }).partial().extend({
  active: z.boolean().optional(),
});
export type UpdateUserInput = z.input<typeof updateUserSchema>;

export const resetPasswordSchema = z.object({ newPassword: passwordSchema });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const userListQuerySchema = paginationQuerySchema.extend({
  roleId: z.uuid().optional(),
  active: z.enum(['true', 'false']).optional(),
});
export type UserListQuery = z.input<typeof userListQuerySchema>;

export interface UserDto {
  id: string;
  name: string;
  username: string;
  email: string | null;
  phone: string | null;
  role: { id: string; name: string; code: string | null };
  branchId: string | null;
  kitchenId: string | null;
  active: boolean;
  locked: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}
