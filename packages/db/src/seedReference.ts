import { DEFAULT_ROLES, NOTIFICATION_TYPES, SETTING_DEFAULTS } from '@jb/contracts';
import type { PrismaClient } from './generated/prisma/client';

/**
 * Idempotent reference data: one branch, store and kitchen (FR-SET-01), the four system roles with
 * the SRS 4.12 matrix (FR-USR-02) and default settings. It never overwrites edits made later.
 */
export const seedReferenceData = async (prisma: PrismaClient) => {
  const branch = await prisma.branch.upsert({
    where: { code: 'MAIN' },
    update: {},
    create: { code: 'MAIN', name: 'Main branch' },
  });
  const store = await prisma.store.upsert({
    where: { code: 'MAIN-STORE' },
    update: {},
    create: { code: 'MAIN-STORE', name: 'Main store', branchId: branch.id },
  });
  const kitchen = await prisma.kitchen.upsert({
    where: { code: 'MAIN-KITCHEN' },
    update: {},
    create: { code: 'MAIN-KITCHEN', name: 'Main kitchen', branchId: branch.id },
  });

  for (const def of DEFAULT_ROLES) {
    const existing = await prisma.role.findUnique({ where: { code: def.code } });
    if (existing) continue;
    await prisma.role.create({
      data: {
        code: def.code,
        name: def.name,
        description: def.description,
        isSystem: true,
        restrictToOwnKitchen: def.restrictToOwnKitchen,
        permissions: {
          create: def.permissions.map((key) => {
            const [module, action] = key.split(':') as [string, string];
            return { module, action };
          }),
        },
      },
    });
  }

  for (const [key, value] of Object.entries(SETTING_DEFAULTS)) {
    // Null defaults (such as the logo) are not stored; readers fall back to the default.
    if (value === null) continue;
    await prisma.setting.upsert({ where: { key }, update: {}, create: { key, value } });
  }

  // FR-SET-03: units, with factors to the base unit of each dimension (kg, L, pc).
  const units = [
    { name: 'Kilogram', symbol: 'kg', dimension: 'weight', factor: '1' },
    { name: 'Gram', symbol: 'g', dimension: 'weight', factor: '0.001' },
    { name: 'Litre', symbol: 'L', dimension: 'volume', factor: '1' },
    { name: 'Millilitre', symbol: 'ml', dimension: 'volume', factor: '0.001' },
    { name: 'Piece', symbol: 'pc', dimension: 'count', factor: '1' },
    { name: 'Dozen', symbol: 'dozen', dimension: 'count', factor: '12' },
  ];
  for (const u of units) {
    await prisma.unit.upsert({ where: { symbol: u.symbol }, update: {}, create: u });
  }

  // FR-SET-02 and the PRD: the four business lines.
  for (const name of ['Restaurant', 'Bakery', 'Catering', 'Frozen Food']) {
    await prisma.section.upsert({ where: { name }, update: {}, create: { name } });
  }

  // PRD Part A examples; the Admin edits or switches these off.
  for (const name of ['Dry goods', 'Dairy', 'Oil', 'Meat', 'Packaging']) {
    await prisma.materialCategory.upsert({ where: { name }, update: {}, create: { name } });
  }

  // FR-SET-09: leftover actions named in the PRD.
  const leftoverActions = [
    { name: 'Keep for tomorrow', effect: 'keep_in_stock' },
    { name: 'Turn into another item', effect: 'convert_to_item' },
    { name: 'Staff meal', effect: 'staff_meal' },
    { name: 'Waste', effect: 'waste' },
  ];
  for (const a of leftoverActions) {
    await prisma.leftoverAction.upsert({ where: { name: a.name }, update: {}, create: a });
  }

  // FR-SET-10: starting damage and stock-count reasons.
  const reasons = [
    { name: 'Spoiled', appliesTo: 'damage' },
    { name: 'Damaged', appliesTo: 'damage' },
    { name: 'Expired', appliesTo: 'damage' },
    { name: 'Physical count difference', appliesTo: 'count' },
  ];
  for (const r of reasons) {
    await prisma.adjustmentReason.upsert({ where: { name: r.name }, update: {}, create: r });
  }

  // FR-NTF-02: default notification routing, only for types not configured yet.
  const roles = await prisma.role.findMany({ where: { code: { not: null } } });
  for (const [type, def] of Object.entries(NOTIFICATION_TYPES)) {
    if ((await prisma.notificationRule.count({ where: { type } })) > 0) continue;
    const roleIds = roles
      .filter((r) => (def.defaultRoles as readonly string[]).includes(r.code!))
      .map((r) => r.id);
    await prisma.notificationRule.createMany({ data: roleIds.map((roleId) => ({ type, roleId })) });
  }

  return { branch, store, kitchen };
};
