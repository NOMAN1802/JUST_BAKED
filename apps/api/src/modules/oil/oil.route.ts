import { Router } from 'express';
import { idSchema, reasonSchema } from '@jb/contracts';
import { auditMeta } from '../../lib/audit';
import { idParam, ok, parse } from '../../lib/http';
import { authorize, kitchenScope } from '../../middlewares/authorize';
import { AppError } from '../../utils/AppError';
import * as oil from './oil.service';

/** FR-OIL: shared reusable ingredients. Kitchen staff work in their own kitchen (FR-USR-04). */
/** The decision in the URL: only "approve" or "reject" (anything else is not a route). */
const isApprove = (decision: unknown) => {
  if (decision !== 'approve' && decision !== 'reject') throw AppError.notFound('Page');
  return decision === 'approve';
};

export const oilRouter = Router();

oilRouter.get('/', authorize('oilBatches', 'view'), async (req, res) => {
  const { data, meta } = await oil.listOilBatches(req.query, kitchenScope(req));
  ok(res, data, { meta });
});

oilRouter.get('/options', authorize('oilBatches', 'view'), async (req, res) => {
  ok(res, await oil.oilOptions(req.auth!));
});

oilRouter.get('/:id', authorize('oilBatches', 'view'), async (req, res) => {
  ok(res, await oil.getOilBatch(idParam(req), kitchenScope(req)));
});

oilRouter.post('/', authorize('oilBatches', 'create'), async (req, res) => {
  ok(res, await oil.createOilBatch(req.body, req.auth!, kitchenScope(req), auditMeta(req)), {
    status: 201,
    message: 'Oil batch saved as draft',
  });
});

oilRouter.put('/:id', authorize('oilBatches', 'edit'), async (req, res) => {
  ok(
    res,
    await oil.updateOilBatch(idParam(req), req.body, req.auth!, kitchenScope(req), auditMeta(req)),
    {
      message: 'Oil batch saved',
    },
  );
});

oilRouter.delete('/:id', authorize('oilBatches', 'create'), async (req, res) => {
  await oil.deleteDraftOilBatch(idParam(req), req.auth!, kitchenScope(req), auditMeta(req));
  ok(res, null, { message: 'Draft discarded' });
});

oilRouter.post('/:id/submit', authorize('oilBatches', 'create'), async (req, res) => {
  ok(res, await oil.submitOilBatch(idParam(req), req.auth!, kitchenScope(req), auditMeta(req)), {
    message: 'Sent for approval',
  });
});

oilRouter.post('/:id/approve', authorize('oilBatches', 'approve'), async (req, res) => {
  ok(res, await oil.approveOilBatch(idParam(req), req.auth!, kitchenScope(req), auditMeta(req)), {
    message: 'Oil batch opened; oil issued from the store',
  });
});

oilRouter.post('/:id/reject', authorize('oilBatches', 'approve'), async (req, res) => {
  const { reason } = parse(reasonSchema, req.body);
  ok(
    res,
    await oil.rejectOilBatch(idParam(req), reason, req.auth!, kitchenScope(req), auditMeta(req)),
    {
      message: 'Oil batch rejected',
    },
  );
});

oilRouter.post('/:id/top-ups', authorize('oilBatches', 'edit'), async (req, res) => {
  ok(
    res,
    await oil.requestTopUp(idParam(req), req.body, req.auth!, kitchenScope(req), auditMeta(req)),
    {
      status: 201,
      message: 'Top-up sent for approval',
    },
  );
});

oilRouter.post(
  '/:id/top-ups/:issueId/:decision',
  authorize('oilBatches', 'approve'),
  async (req, res) => {
    const issueId = idSchema.parse(req.params.issueId);
    const approve = isApprove(req.params.decision);
    ok(
      res,
      await oil.decideTopUp(
        idParam(req),
        issueId,
        approve,
        req.auth!,
        kitchenScope(req),
        auditMeta(req),
      ),
      {
        message: approve ? 'Top-up approved; oil issued' : 'Top-up rejected',
      },
    );
  },
);

oilRouter.post('/:id/close', authorize('oilBatches', 'edit'), async (req, res) => {
  const dto = await oil.closeBatch(
    idParam(req),
    req.body,
    req.auth!,
    kitchenScope(req),
    auditMeta(req),
  );
  ok(res, dto, {
    message:
      dto.status === 'closing' ? 'Discard sent for approval' : 'Oil batch closed; cost shared out',
  });
});

oilRouter.post('/:id/close/:decision', authorize('oilBatches', 'approve'), async (req, res) => {
  const approve = isApprove(req.params.decision);
  const reason = approve ? null : parse(reasonSchema, req.body).reason;
  ok(
    res,
    await oil.decideClose(
      idParam(req),
      approve,
      reason,
      req.auth!,
      kitchenScope(req),
      auditMeta(req),
    ),
    {
      message: approve ? 'Oil batch closed' : 'Discard refused; the batch stays open',
    },
  );
});
