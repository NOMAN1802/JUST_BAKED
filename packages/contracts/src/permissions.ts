/** Modules and actions for role permissions (FR-USR-03, SRS 4.12). */
export const MODULES = [
  'users',
  'roles',
  'settings',
  'masterData',
  'recipes',
  'purchases',
  'openingStock',
  'stockAdjustments',
  'production',
  'oilBatches',
  'leftovers',
  'finishedStock',
  'salesImport',
  'dashboard',
  'reports',
  'auditLog',
] as const;
export type Module = (typeof MODULES)[number];

export const ACTIONS = ['view', 'create', 'edit', 'approve', 'delete', 'export'] as const;
export type Action = (typeof ACTIONS)[number];

export type PermissionKey = `${Module}:${Action}`;

export const MODULE_LABELS: Record<Module, string> = {
  users: 'Users',
  roles: 'Roles',
  settings: 'Settings',
  masterData: 'Master data',
  recipes: 'Recipes',
  purchases: 'Purchases',
  openingStock: 'Opening stock',
  stockAdjustments: 'Damage & stock count',
  production: 'Production',
  oilBatches: 'Oil batches',
  leftovers: 'Leftovers',
  finishedStock: 'Finished stock',
  salesImport: 'Sales import & mapping',
  dashboard: 'Admin dashboard',
  reports: 'Reports',
  auditLog: 'Audit log',
};

export const SYSTEM_ROLES = {
  admin: 'admin',
  manager: 'manager',
  storeKeeper: 'store_keeper',
  kitchenStaff: 'kitchen_staff',
} as const;
export type SystemRole = (typeof SYSTEM_ROLES)[keyof typeof SYSTEM_ROLES];

export const permissionKey = (module: Module, action: Action): PermissionKey =>
  `${module}:${action}`;

/** Every permission; the admin role always has all of them (FR-USR-05). */
export const ALL_PERMISSIONS: PermissionKey[] = MODULES.flatMap((m) =>
  ACTIONS.map((a) => permissionKey(m, a)),
);

const grant = (module: Module, ...actions: Action[]): PermissionKey[] =>
  actions.map((a) => permissionKey(module, a));

export interface SystemRoleDefinition {
  code: SystemRole;
  name: string;
  description: string;
  restrictToOwnKitchen: boolean;
  permissions: PermissionKey[];
}

/**
 * Default permission matrix, SRS 4.12. Seeded once; after that the Admin edits it (FR-USR-03).
 * Report-level limits (Manager: stock + production; Store keeper: stock) are applied per report in Phase 9.
 */
export const DEFAULT_ROLES: SystemRoleDefinition[] = [
  {
    code: SYSTEM_ROLES.admin,
    name: 'Admin',
    description: 'Owner / head office. Sets up everything and sees all reports.',
    restrictToOwnKitchen: false,
    permissions: ALL_PERMISSIONS,
  },
  {
    code: SYSTEM_ROLES.manager,
    name: 'Manager',
    description: 'Runs the store and kitchen; approves purchases, production and stock fixes.',
    restrictToOwnKitchen: false,
    permissions: [
      ...grant('masterData', 'view', 'create', 'edit', 'export'),
      ...grant('recipes', 'view', 'create', 'edit', 'export'),
      ...grant('purchases', 'view', 'approve', 'export'),
      ...grant('stockAdjustments', 'view', 'approve', 'export'),
      ...grant('production', 'view', 'approve', 'export'),
      ...grant('oilBatches', 'view', 'approve', 'export'),
      ...grant('leftovers', 'view', 'approve', 'export'),
      ...grant('finishedStock', 'view', 'export'),
      ...grant('salesImport', 'view', 'create', 'edit', 'export'),
      ...grant('dashboard', 'view'),
      ...grant('reports', 'view', 'export'),
    ],
  },
  {
    code: SYSTEM_ROLES.storeKeeper,
    name: 'Store keeper',
    description: 'Records purchases, opening stock, damage and stock counts.',
    restrictToOwnKitchen: false,
    permissions: [
      ...grant('masterData', 'view'),
      ...grant('purchases', 'view', 'create', 'edit'),
      ...grant('openingStock', 'view', 'create'),
      ...grant('stockAdjustments', 'view', 'create', 'edit'),
      ...grant('reports', 'view', 'export'),
    ],
  },
  {
    code: SYSTEM_ROLES.kitchenStaff,
    name: 'Kitchen staff',
    description: 'Records production, oil batches and leftovers for their own kitchen.',
    restrictToOwnKitchen: true,
    permissions: [
      ...grant('recipes', 'view'),
      ...grant('production', 'view', 'create', 'edit'),
      ...grant('oilBatches', 'view', 'create', 'edit'),
      ...grant('leftovers', 'view', 'create'),
      ...grant('finishedStock', 'view'),
    ],
  },
];
