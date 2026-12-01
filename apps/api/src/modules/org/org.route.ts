import { Router } from 'express';
import { ok } from '../../lib/http';
import { db } from '../../lib/prisma';

/** Active branches with their stores and kitchens, for pickers. Full setup screens come in Phase 3. */
export const orgRouter = Router();

orgRouter.get('/', async (_req, res) => {
  const branches = await db().branch.findMany({
    where: { active: true },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      code: true,
      name: true,
      stores: { where: { active: true }, select: { id: true, code: true, name: true } },
      kitchens: { where: { active: true }, select: { id: true, code: true, name: true } },
    },
  });
  ok(res, branches);
});
