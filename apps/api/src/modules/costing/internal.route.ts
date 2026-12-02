import { timingSafeEqual } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { monthOf, previousMonth } from '@jb/domain';
import { workerToken } from '../../config/env';
import { auditMeta } from '../../lib/audit';
import { ok } from '../../lib/http';
import { AppError } from '../../utils/AppError';
import { runMonthEnd } from './costing.service';

/** Only the worker, holding WORKER_TOKEN, may call these (no user session). */
const workerOnly: RequestHandler = (req, _res, next) => {
  const expected = workerToken();
  const given = req.get('x-worker-token') ?? '';
  if (
    !expected ||
    given.length !== expected.length ||
    !timingSafeEqual(Buffer.from(given), Buffer.from(expected))
  )
    throw AppError.unauthorized('Worker token required');
  next();
};

export const internalRouter = Router();

/** FR-CST-03: scheduled month-end run for the month that just ended, at default amounts. */
internalRouter.post('/month-end', workerOnly, async (req, res) => {
  const month =
    typeof req.body?.month === 'string' ? req.body.month : previousMonth(monthOf(new Date()));
  ok(res, await runMonthEnd({ month }, null, { ...auditMeta(req), username: 'worker' }));
});
