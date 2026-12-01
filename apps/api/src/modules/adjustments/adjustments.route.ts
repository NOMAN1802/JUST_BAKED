import { Router } from 'express';
import { reasonSchema } from '@jb/contracts';
import { auditMeta } from '../../lib/audit';
import { idParam, ok, parse } from '../../lib/http';
import { authorize } from '../../middlewares/authorize';
import * as adj from './adjustments.service';

/** FR-STK-04/05: damage and stock counts, approved by the Manager. */
export const adjustmentsRouter = Router();

adjustmentsRouter.get('/', authorize('stockAdjustments', 'view'), async (req, res) => {
  const { data, meta } = await adj.listAdjustments(req.query);
  ok(res, data, { meta });
});
adjustmentsRouter.get('/:id', authorize('stockAdjustments', 'view'), async (req, res) => {
  ok(res, await adj.getAdjustment(idParam(req)));
});
adjustmentsRouter.post('/', authorize('stockAdjustments', 'create'), async (req, res) => {
  ok(res, await adj.createAdjustment(req.body, req.auth!, auditMeta(req)), {
    status: 201,
    message: 'Saved as draft',
  });
});
adjustmentsRouter.put('/:id', authorize('stockAdjustments', 'edit'), async (req, res) => {
  ok(res, await adj.updateAdjustment(idParam(req), req.body, req.auth!, auditMeta(req)), {
    message: 'Saved',
  });
});
adjustmentsRouter.delete('/:id', authorize('stockAdjustments', 'create'), async (req, res) => {
  await adj.deleteDraftAdjustment(idParam(req), req.auth!, auditMeta(req));
  ok(res, null, { message: 'Draft discarded' });
});
adjustmentsRouter.post('/:id/submit', authorize('stockAdjustments', 'create'), async (req, res) => {
  ok(res, await adj.submitAdjustment(idParam(req), req.auth!, auditMeta(req)), {
    message: 'Sent for approval',
  });
});
adjustmentsRouter.post(
  '/:id/approve',
  authorize('stockAdjustments', 'approve'),
  async (req, res) => {
    ok(res, await adj.approveAdjustment(idParam(req), req.auth!, auditMeta(req)), {
      message: 'Approved; stock updated',
    });
  },
);
adjustmentsRouter.post(
  '/:id/reject',
  authorize('stockAdjustments', 'approve'),
  async (req, res) => {
    const { reason } = parse(reasonSchema, req.body);
    ok(res, await adj.rejectAdjustment(idParam(req), reason, req.auth!, auditMeta(req)), {
      message: 'Rejected',
    });
  },
);
