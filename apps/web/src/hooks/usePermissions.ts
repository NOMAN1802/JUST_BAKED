import { useCallback } from 'react';
import { canSeeReportCategory, type PermissionKey, type ReportCategory } from '@jb/contracts';
import { useAppSelector } from './store';

type Needs = PermissionKey | readonly PermissionKey[];

/** What a screen needs: any one of the permissions, and any one of the report categories. */
export interface Access {
  needs?: Needs;
  reports?: readonly ReportCategory[];
}

/** Permission checks for showing UI. The API checks again on every request (NFR-05). */
export const usePermissions = () => {
  const user = useAppSelector((s) => s.auth.user);
  const can = useCallback(
    (needed?: Needs) => {
      if (!needed) return true;
      if (!user) return false;
      const list = typeof needed === 'string' ? [needed] : needed;
      return list.length === 0 || list.some((p) => user.permissions.includes(p));
    },
    [user],
  );
  /** SRS 4.12: the same report-category rule the API applies to Reports and Costing. */
  const seesReports = useCallback(
    (category: ReportCategory) =>
      !!user &&
      canSeeReportCategory(
        {
          isAdmin: user.role.code === 'admin',
          roleCode: user.role.code,
          has: (p) => user.permissions.includes(p),
        },
        category,
      ),
    [user],
  );
  const allows = useCallback(
    (access: Access) =>
      can(access.needs) && (!access.reports || access.reports.some((c) => seesReports(c))),
    [can, seesReports],
  );
  return { user, can, seesReports, allows };
};
