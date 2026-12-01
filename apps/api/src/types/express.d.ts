import type { PermissionKey } from '@jb/contracts';

export interface AuthContext {
  userId: string;
  username: string;
  sessionId: string;
  roleId: string;
  roleCode: string | null;
  isAdmin: boolean;
  permissions: Set<PermissionKey>;
  branchId: string | null;
  kitchenId: string | null;
  /** FR-USR-04: limit data to `kitchenId`. */
  restrictToOwnKitchen: boolean;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export {};
