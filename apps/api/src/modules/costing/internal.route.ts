import { timingSafeEqual } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { monthOf, previousMonth } from '@jb/domain';
import { workerToken } from '../../config/env';
import { auditMeta } from '../../lib/audit';
import { ok } from '../../lib/http';
import { AppError } from '../../utils/AppError';
import { getSalesAdapter } from '../sales/sales.adapter';
import { syncSales } from '../sales/sales.service';
import { runMonthEnd } from './costing.service';

/**
 * Only the scheduler, holding WORKER_TOKEN, may call these (no user session). The worker sends it
 * as `x-worker-token`; Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`, so on Vercel
 * CRON_SECRET is set to the same value.
 */
const workerOnly: RequestHandler = (req, _res, next) => {
  const expected = workerToken();
  const bearer = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
  const given = req.get('x-worker-token') ?? bearer ?? '';
  if (
    !expected ||
    given.length !== expected.length ||
    !timingSafeEqual(Buffer.from(given), Buffer.from(expected))
  )
    throw AppError.unauthorized('Worker token required');
  next();
};

/** FR-CST-03: scheduled month-end run for the month that just ended, at default amounts. */
const monthEnd: RequestHandler = async (req, res) => {
  const month =
    typeof req.body?.month === 'string' ? req.body.month : previousMonth(monthOf(new Date()));
  ok(res, await runMonthEnd({ month }, null, { ...auditMeta(req), username: 'worker' }));
};

/** FR-SAL-01: the scheduler asks regularly; a sync runs once the set interval has passed. */
const salesSync: RequestHandler = async (req, res) => {
  if (!getSalesAdapter()) {
    ok(res, { ran: false, reason: 'No sales app connection is set up yet' });
    return;
  }
  const run = await syncSales(null, { ...auditMeta(req), username: 'worker' }, true);
  ok(res, { ran: !!run, run });
};

export const internalRouter = Router();

// POST for the worker; GET for Vercel Cron, which can only send GET requests.
internalRouter.post('/month-end', workerOnly, monthEnd);
internalRouter.get('/month-end', workerOnly, monthEnd);
internalRouter.post('/sales-sync', workerOnly, salesSync);
internalRouter.get('/sales-sync', workerOnly, salesSync);
