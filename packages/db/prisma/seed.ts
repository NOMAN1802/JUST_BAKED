/** `pnpm db:seed`: reference data plus the first Admin. Safe to run again. */
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { config as loadEnv } from 'dotenv';
import { SYSTEM_ROLES } from '@jb/contracts';
import { createPrismaClient, seedReferenceData } from '../src/index';

loadEnv({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
const prisma = createPrismaClient(url);

const main = async () => {
  const { branch, kitchen } = await seedReferenceData(prisma);

  const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: SYSTEM_ROLES.admin } });
  const anyAdmin = await prisma.user.findFirst({ where: { roleId: adminRole.id } });
  if (!anyAdmin) {
    const username = (process.env.SEED_ADMIN_USERNAME ?? 'admin').toLowerCase();
    const password = process.env.SEED_ADMIN_PASSWORD;
    if (!password) throw new Error('Set SEED_ADMIN_PASSWORD in .env to create the first Admin');
    await prisma.user.create({
      data: {
        name: 'Administrator',
        username,
        passwordHash: await bcrypt.hash(password, 12),
        roleId: adminRole.id,
        branchId: branch.id,
        kitchenId: kitchen.id,
      },
    });
    console.info(`[seed] created Admin user "${username}"`);
  }
  console.info('[seed] done');
};

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
