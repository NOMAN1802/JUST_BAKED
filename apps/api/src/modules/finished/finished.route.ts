import { Router } from 'express';
import { todayDhaka } from '../../lib/dates';
import { idParam, ok } from '../../lib/http';
import { authorize } from '../../middlewares/authorize';
import {
  finishedDailySheet,
  finishedLedger,
  finishedLots,
  finishedStock,
} from './finished.queries';

/** FR-FGS: finished food stock (read-only; it changes only through production, sales and leftovers). */
export const finishedRouter = Router();
const canView = authorize('finishedStock', 'view');

finishedRouter.get('/', canView, async (req, res) => {
  const { data, meta, totalValue } = await finishedStock(req.query, req.auth!);
  res.json({ success: true, data, meta, totalValue });
});

finishedRouter.get('/daily-sheet', canView, async (req, res) => {
  ok(res, await finishedDailySheet(String(req.query.date ?? todayDhaka()), req.auth!));
});

finishedRouter.get('/items/:id/lots', canView, async (req, res) => {
  ok(res, await finishedLots(idParam(req), req.query.all === 'true', req.auth!));
});

finishedRouter.get('/items/:id/ledger', canView, async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const { data, meta } = await finishedLedger(idParam(req), page, limit, req.auth!);
  ok(res, data, { meta });
});
