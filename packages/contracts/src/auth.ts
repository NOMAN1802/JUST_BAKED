import { z } from 'zod';
import type { PermissionKey } from './permissions';

/** Password policy for every password set in the app. */
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password is too long')
  // bcrypt reads only the first 72 bytes; longer would silently ignore the rest.
  .refine((v) => new TextEncoder().encode(v).length <= 72, 'Password is too long')
  .regex(/[A-Za-z]/, 'Password needs a letter')
  .regex(/\d/, 'Password needs a number');

/** FR-USR-06: log in with username or email. */
export const loginSchema = z.object({
  login: z.string().trim().min(1, 'Enter your username or email').max(254),
  password: z.string().min(1, 'Enter your password').max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: passwordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    path: ['newPassword'],
    message: 'New password must be different',
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/** The signed-in user as the web app sees it. */
export interface AuthUser {
  id: string;
  name: string;
  username: string;
  email: string | null;
  role: { id: string; code: string | null; name: string; restrictToOwnKitchen: boolean };
  branchId: string | null;
  kitchenId: string | null;
  permissions: PermissionKey[];
}

export interface LoginResult {
  accessToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: AuthUser;
}
