import { Router } from 'express';
import { ok } from '../../lib/http';
import { authorize } from '../../middlewares/authorize';

/** Reports index. Reports arrive in Phase 9; access control applies already (AT-12). */
export const reportsRouter = Router();

reportsRouter.get('/', authorize('reports', 'view'), (_req, res) => {
  ok(res, [] as { key: string; title: string }[]);
});
