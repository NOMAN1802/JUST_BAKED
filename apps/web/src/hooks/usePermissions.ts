import { useCallback } from 'react';
import type { PermissionKey } from '@jb/contracts';
import { useAppSelector } from './store';

/** Permission checks for showing UI. The API checks again on every request (NFR-05). */
export const usePermissions = () => {
  const user = useAppSelector((s) => s.auth.user);
  const can = useCallback(
    (needed?: PermissionKey | readonly PermissionKey[]) => {
      if (!needed) return true;
      if (!user) return false;
      const list = typeof needed === 'string' ? [needed] : needed;
      return list.length === 0 || list.some((p) => user.permissions.includes(p));
    },
    [user],
  );
  return { user, can };
};
