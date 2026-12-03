import { Router } from 'express';
import { auditMeta } from '../../lib/audit';
import { ok } from '../../lib/http';
import { authorize, kitchenScopedQuery } from '../../middlewares/authorize';
import { previousMonth, monthOf } from '@jb/domain';
import * as costing from './costing.service';

/** FR-CST: month-end spreading (Admin), cost breakdown and variance (reports). */
export const costingRouter = Router();

costingRouter.get('/month-end', authorize('reports', 'view'), async (req, res) => {
  ok(
    res,
    await costing.monthEndStatus(String(req.query.month ?? previousMonth(monthOf(new Date())))),
  );
});

/** Admin only by default (settings). */
costingRouter.post('/month-end', authorize('settings', 'edit'), async (req, res) => {
  ok(res, await costing.runMonthEnd(req.body, req.auth!.userId, auditMeta(req)), {
    message: 'Monthly costs spread over the month’s production',
  });
});

costingRouter.get('/breakdown', authorize('reports', 'view'), async (req, res) => {
  ok(res, await costing.costBreakdown(kitchenScopedQuery(req) as never));
});

costingRouter.get('/variance', authorize('reports', 'view'), async (req, res) => {
  ok(res, await costing.costVariance(kitchenScopedQuery(req) as never));
});
