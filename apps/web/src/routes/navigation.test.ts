import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROLES,
  canSeeReportCategory,
  type PermissionKey,
  type ReportCategory,
  type SystemRole,
} from '@jb/contracts';
import { linkForPath, visibleNavigation } from './navigation';

interface Access {
  needs?: PermissionKey | readonly PermissionKey[];
  reports?: readonly ReportCategory[];
}

/** The same check as `usePermissions().allows`, for a built-in role's default permissions. */
const allowsFor = (code: SystemRole) => {
  const role = DEFAULT_ROLES.find((r) => r.code === code)!;
  const has = (p: PermissionKey) => role.permissions.includes(p);
  const viewer = { isAdmin: code === 'admin', roleCode: code, has };
  return ({ needs, reports }: Access) => {
    const list = needs === undefined ? [] : typeof needs === 'string' ? [needs] : needs;
    return (
      (list.length === 0 || list.some(has)) &&
      (!reports || reports.some((c) => canSeeReportCategory(viewer, c)))
    );
  };
};

const labels = (code: SystemRole) => visibleNavigation(allowsFor(code)).map((i) => i.label);

describe('Costing follows the report categories (SRS 4.12)', () => {
  it('shows Costing to the Admin and the Manager, not to the Store keeper or kitchen staff', () => {
    expect(labels('admin')).toContain('Costing');
    expect(labels('manager')).toContain('Costing');
    expect(labels('store_keeper')).not.toContain('Costing');
    expect(labels('kitchen_staff')).not.toContain('Costing');
  });

  it('never lists the route-only tabs in the sidebar', () => {
    expect(labels('admin')).not.toContain('Variance');
    expect(labels('admin')).not.toContain('Month end');
  });

  it('guards each tab: the Manager opens Variance but not Month end', () => {
    const manager = allowsFor('manager');
    const store = allowsFor('store_keeper');
    expect(manager(linkForPath('/costing/variance')!)).toBe(true);
    expect(manager(linkForPath('/costing/month-end')!)).toBe(false);
    expect(store(linkForPath('/costing')!)).toBe(false);
    expect(store(linkForPath('/costing/variance')!)).toBe(false);
    expect(allowsFor('admin')(linkForPath('/costing/month-end')!)).toBe(true);
  });
});
