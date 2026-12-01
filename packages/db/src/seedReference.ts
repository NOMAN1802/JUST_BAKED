import { DEFAULT_ROLES, SETTING_DEFAULTS } from '@jb/contracts';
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
    await prisma.setting.upsert({ where: { key }, update: {}, create: { key, value } });
  }

  return { branch, store, kitchen };
};
