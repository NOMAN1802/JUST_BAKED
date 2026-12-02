import { Router } from 'express';
import { reasonSchema } from '@jb/contracts';
import { auditMeta } from '../../lib/audit';
import { idParam, ok, parse } from '../../lib/http';
import { authorize, kitchenScope } from '../../middlewares/authorize';
import { productionOptions } from './production.options';
import * as production from './production.service';

/** FR-PRD: production with approval. Kitchen staff only see their own kitchen (FR-USR-04). */
export const productionRouter = Router();

productionRouter.get('/', authorize('production', 'view'), async (req, res) => {
  const { data, meta } = await production.listProductions(req.query, kitchenScope(req));
  ok(res, data, { meta });
});

productionRouter.get('/options', authorize('production', 'view'), async (req, res) => {
  ok(res, await productionOptions(kitchenScope(req)));
});

productionRouter.get('/:id', authorize('production', 'view'), async (req, res) => {
  ok(res, await production.getProduction(idParam(req), kitchenScope(req)));
});

productionRouter.post('/', authorize('production', 'create'), async (req, res) => {
  ok(
    res,
    await production.createProduction(req.body, req.auth!, kitchenScope(req), auditMeta(req)),
    { status: 201, message: 'Production saved as draft' },
  );
});

productionRouter.put('/:id', authorize('production', 'edit'), async (req, res) => {
  ok(
    res,
    await production.updateProduction(
      idParam(req),
      req.body,
      req.auth!,
      kitchenScope(req),
      auditMeta(req),
    ),
    { message: 'Production saved' },
  );
});

productionRouter.delete('/:id', authorize('production', 'create'), async (req, res) => {
  await production.deleteDraftProduction(
    idParam(req),
    req.auth!,
    kitchenScope(req),
    auditMeta(req),
  );
  ok(res, null, { message: 'Draft discarded' });
});

productionRouter.post('/:id/submit', authorize('production', 'create'), async (req, res) => {
  ok(
    res,
    await production.submitProduction(idParam(req), req.auth!, kitchenScope(req), auditMeta(req)),
    { message: 'Sent for approval' },
  );
});

productionRouter.post('/:id/approve', authorize('production', 'approve'), async (req, res) => {
  ok(
    res,
    await production.approveProduction(idParam(req), req.auth!, kitchenScope(req), auditMeta(req)),
    {
      message: 'Production approved; output added to finished stock',
    },
  );
});

productionRouter.post('/:id/reject', authorize('production', 'approve'), async (req, res) => {
  const { reason } = parse(reasonSchema, req.body);
  ok(
    res,
    await production.rejectProduction(
      idParam(req),
      reason,
      req.auth!,
      kitchenScope(req),
      auditMeta(req),
    ),
    {
      message: 'Production rejected',
    },
  );
});

/** Admin only by default (SRS 4.12: delete or reverse records). */
productionRouter.post('/:id/reverse', authorize('production', 'delete'), async (req, res) => {
  const { reason } = parse(reasonSchema, req.body);
  ok(
    res,
    await production.reverseProduction(
      idParam(req),
      reason,
      req.auth!,
      kitchenScope(req),
      auditMeta(req),
    ),
    {
      message: 'Production reversed',
    },
  );
});

/** FR-LFT-05: unused material goes back to the lots it came from. */
productionRouter.post('/:id/returns', authorize('leftovers', 'create'), async (req, res) => {
  ok(
    res,
    await production.returnMaterial(
      idParam(req),
      req.body,
      req.auth!,
      kitchenScope(req),
      auditMeta(req),
    ),
    {
      status: 201,
      message: 'Material returned to the store',
    },
  );
});
