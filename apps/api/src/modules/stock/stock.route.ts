import { Router } from 'express';
import { reasonSchema } from '@jb/contracts';
import { auditMeta } from '../../lib/audit';
import { idParam, ok, parse } from '../../lib/http';
import { authorize, authorizeAny } from '../../middlewares/authorize';
import {
  getOpeningStock,
  lockOpeningStock,
  setOpeningStock,
  unlockOpeningStock,
} from './opening.service';
import { activeAlerts, dailySheet, liveStock, materialLedger, materialLots } from './stock.queries';
import { todayDhaka } from '../../lib/dates';
import { AppError } from '../../utils/AppError';

/** Stock views are open to buyers, counters and approvers (SRS 4.12). */
const canSeeStock = authorizeAny(
  'purchases:view',
  'stockAdjustments:view',
  'openingStock:view',
  'dashboard:view',
);

export const stockRouter = Router();

stockRouter.get('/live', canSeeStock, async (req, res) => {
  const { data, meta, totalValue } = await liveStock(req.query, req.auth!);
  res.json({ success: true, data, meta, totalValue });
});

stockRouter.get('/alerts', canSeeStock, async (req, res) => {
  ok(res, await activeAlerts(req.auth!));
});

stockRouter.get('/daily-sheet', canSeeStock, async (req, res) => {
  ok(res, await dailySheet(String(req.query.date ?? todayDhaka()), req.auth!));
});

stockRouter.get('/materials/:id/lots', canSeeStock, async (req, res) => {
  ok(res, await materialLots(idParam(req), req.query.all === 'true', req.auth!));
});

stockRouter.get('/materials/:id/ledger', canSeeStock, async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const { data, meta } = await materialLedger(idParam(req), page, limit, req.auth!);
  ok(res, data, { meta });
});

// FR-STK-01: opening stock.
stockRouter.get('/opening', authorize('openingStock', 'view'), async (req, res) => {
  ok(res, await getOpeningStock(req.auth!));
});

stockRouter.put('/opening/:id', authorize('openingStock', 'create'), async (req, res) => {
  await setOpeningStock(idParam(req), req.body, req.auth!, auditMeta(req));
  ok(res, await getOpeningStock(req.auth!), { message: 'Opening stock saved' });
});

const adminOnly = authorize('openingStock', 'approve');

stockRouter.post('/opening/lock', adminOnly, async (req, res) => {
  if (!req.auth!.isAdmin) throw AppError.forbidden('Only the Admin can lock opening stock');
  await lockOpeningStock(req.auth!, auditMeta(req));
  ok(res, await getOpeningStock(req.auth!), { message: 'Opening stock locked' });
});

stockRouter.post('/opening/unlock', adminOnly, async (req, res) => {
  if (!req.auth!.isAdmin) throw AppError.forbidden('Only the Admin can unlock opening stock');
  const { reason } = parse(reasonSchema, req.body);
  await unlockOpeningStock(reason, req.auth!, auditMeta(req));
  ok(res, await getOpeningStock(req.auth!), { message: 'Opening stock unlocked' });
});
