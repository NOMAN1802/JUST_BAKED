import { Router } from 'express';
import { isoDateSchema, reasonSchema } from '@jb/contracts';
import { auditMeta } from '../../lib/audit';
import { idParam, ok, parse } from '../../lib/http';
import { authorize, kitchenScope } from '../../middlewares/authorize';
import * as leftovers from './leftovers.service';

/** FR-LFT: day-end leftovers. Kitchen staff work in their own kitchen (FR-USR-04). */
export const leftoversRouter = Router();

leftoversRouter.get('/', authorize('leftovers', 'view'), async (req, res) => {
  const { data, meta } = await leftovers.listLeftovers(req.query, kitchenScope(req));
  ok(res, data, { meta });
});

leftoversRouter.get('/summary', authorize('leftovers', 'view'), async (req, res) => {
  const from = req.query.from ? isoDateSchema.parse(req.query.from) : undefined;
  const to = req.query.to ? isoDateSchema.parse(req.query.to) : undefined;
  ok(res, await leftovers.leftoverSummary(from, to, kitchenScope(req)));
});

leftoversRouter.get('/options', authorize('leftovers', 'view'), async (req, res) => {
  ok(res, await leftovers.leftoverOptions(req.auth!));
});

leftoversRouter.get('/:id', authorize('leftovers', 'view'), async (req, res) => {
  ok(res, await leftovers.getLeftover(idParam(req), kitchenScope(req)));
});

leftoversRouter.post('/', authorize('leftovers', 'create'), async (req, res) => {
  const dto = await leftovers.createLeftover(
    req.body,
    req.auth!,
    kitchenScope(req),
    auditMeta(req),
  );
  ok(res, dto, {
    status: 201,
    message:
      dto.status === 'submitted' ? 'Sent for approval (above the value limit)' : 'Leftover saved',
  });
});

leftoversRouter.post('/:id/approve', authorize('leftovers', 'approve'), async (req, res) => {
  ok(
    res,
    await leftovers.decideLeftover(
      idParam(req),
      true,
      null,
      req.auth!,
      kitchenScope(req),
      auditMeta(req),
    ),
    {
      message: 'Leftover approved',
    },
  );
});

leftoversRouter.post('/:id/reject', authorize('leftovers', 'approve'), async (req, res) => {
  const { reason } = parse(reasonSchema, req.body);
  ok(
    res,
    await leftovers.decideLeftover(
      idParam(req),
      false,
      reason,
      req.auth!,
      kitchenScope(req),
      auditMeta(req),
    ),
    {
      message: 'Leftover rejected',
    },
  );
});
