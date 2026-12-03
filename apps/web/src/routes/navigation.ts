import {
  Boxes,
  Calculator,
  ChefHat,
  ClipboardCheck,
  CookingPot,
  Droplets,
  FileBarChart,
  KeyRound,
  LayoutDashboard,
  Package,
  ScrollText,
  Settings,
  ShoppingCart,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type { PermissionKey, ReportCategory } from '@jb/contracts';
import type { IconComponent, NavItem } from '@jb/ui';

/** Any one of these permissions shows the item. No permission means every signed-in user. */
type Needs = PermissionKey | readonly PermissionKey[] | undefined;

interface AppNavLink {
  label: string;
  to: string;
  icon: IconComponent;
  needs?: Needs;
  /** SRS 4.12 report categories: the user must see at least one (Costing). */
  reports?: readonly ReportCategory[];
  /** A route rule only: guards a sub-page but is not shown in the sidebar. */
  hidden?: boolean;
  /** Plan phase that builds this screen; shown on the placeholder page. */
  phase?: number;
}
interface AppNavGroup {
  label: string;
  icon: IconComponent;
  children: AppNavLink[];
}
type AppNavItem = AppNavLink | AppNavGroup;

const APPROVERS: PermissionKey[] = [
  'purchases:approve',
  'production:approve',
  'stockAdjustments:approve',
  'oilBatches:approve',
  'leftovers:approve',
];

/** Sidebar from the project plan (SRS 8.3), with the permission each item needs (SRS 4.12). */
export const appNavigation: AppNavItem[] = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard },
  { label: 'Approvals', to: '/approvals', icon: ClipboardCheck, needs: APPROVERS, phase: 4 },
  { label: 'Purchases', to: '/purchases', icon: ShoppingCart, needs: 'purchases:view', phase: 4 },
  {
    label: 'Stock',
    icon: Boxes,
    children: [
      {
        label: 'Live stock',
        to: '/stock/live',
        icon: Boxes,
        needs: ['purchases:view', 'stockAdjustments:view'],
        phase: 4,
      },
      {
        label: 'Daily sheet',
        to: '/stock/daily',
        icon: ScrollText,
        needs: ['purchases:view', 'stockAdjustments:view'],
        phase: 4,
      },
      {
        label: 'Damage',
        to: '/stock/damage',
        icon: Trash2,
        needs: 'stockAdjustments:view',
        phase: 4,
      },
      {
        label: 'Stock count',
        to: '/stock/count',
        icon: ClipboardCheck,
        needs: 'stockAdjustments:view',
        phase: 4,
      },
      {
        label: 'Opening stock',
        to: '/stock/opening',
        icon: Package,
        needs: 'openingStock:view',
        phase: 4,
      },
    ],
  },
  { label: 'Recipes', to: '/recipes', icon: ChefHat, needs: 'recipes:view', phase: 5 },
  { label: 'Production', to: '/production', icon: CookingPot, needs: 'production:view', phase: 5 },
  { label: 'Oil batches', to: '/oil-batches', icon: Droplets, needs: 'oilBatches:view', phase: 6 },
  { label: 'Leftovers', to: '/leftovers', icon: Trash2, needs: 'leftovers:view', phase: 6 },
  {
    label: 'Finished stock',
    to: '/finished-stock',
    icon: Package,
    needs: 'finishedStock:view',
    phase: 5,
  },
  {
    label: 'Costing',
    to: '/costing',
    icon: Calculator,
    needs: 'reports:view',
    // Cost breakdown and month end are costing reports; variance is a production report.
    reports: ['costing', 'production'],
    phase: 7,
  },
  {
    label: 'Variance',
    to: '/costing/variance',
    icon: Calculator,
    reports: ['production'],
    hidden: true,
  },
  {
    label: 'Month end',
    to: '/costing/month-end',
    icon: Calculator,
    reports: ['costing'],
    hidden: true,
  },
  {
    label: 'Sales import',
    icon: Upload,
    children: [
      {
        label: 'Import runs',
        to: '/sales/runs',
        icon: Upload,
        needs: 'salesImport:view',
        phase: 8,
      },
      {
        label: 'Item mapping',
        to: '/sales/mapping',
        icon: ScrollText,
        needs: 'salesImport:view',
        phase: 8,
      },
      {
        label: 'Manual entry',
        to: '/sales/manual',
        icon: ClipboardCheck,
        needs: 'salesImport:create',
        phase: 8,
      },
    ],
  },
  { label: 'Reports', to: '/reports', icon: FileBarChart, needs: 'reports:view', phase: 9 },
  {
    label: 'Setup',
    to: '/setup',
    icon: Settings,
    needs: ['masterData:view', 'settings:view'],
    phase: 3,
  },
  {
    label: 'Users & roles',
    icon: Users,
    children: [
      { label: 'Users', to: '/users', icon: Users, needs: 'users:view' },
      { label: 'Roles', to: '/roles', icon: KeyRound, needs: 'roles:view' },
    ],
  },
  { label: 'Audit log', to: '/audit', icon: ScrollText, needs: 'auditLog:view' },
];

const isGroup = (i: AppNavItem): i is AppNavGroup => 'children' in i;

/** Every link, flattened, for route guards. */
export const navLinks: AppNavLink[] = appNavigation.flatMap((i) => (isGroup(i) ? i.children : [i]));

/** Finds the nav link that owns a path (longest matching prefix). */
export const linkForPath = (pathname: string): AppNavLink | undefined =>
  navLinks
    .filter((l) =>
      l.to === '/' ? pathname === '/' : pathname === l.to || pathname.startsWith(`${l.to}/`),
    )
    .sort((a, b) => b.to.length - a.to.length)[0];

/** The sidebar for a user: hides links they cannot use and groups left empty. */
export const visibleNavigation = (allows: (link: AppNavLink) => boolean): NavItem[] =>
  appNavigation.flatMap((item): NavItem[] => {
    if (isGroup(item)) {
      const children = item.children
        .filter((c) => !c.hidden && allows(c))
        .map(({ label, to, icon }) => ({ label, to, icon }));
      return children.length ? [{ label: item.label, icon: item.icon, children }] : [];
    }
    return !item.hidden && allows(item)
      ? [{ label: item.label, to: item.to, icon: item.icon }]
      : [];
  });
