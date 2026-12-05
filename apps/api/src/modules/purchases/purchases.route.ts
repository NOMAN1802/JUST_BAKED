import { Router } from 'express';
import { reasonSchema } from '@jb/contracts';
import { auditMeta } from '../../lib/audit';
import { idParam, ok, parse } from '../../lib/http';
import { authorize } from '../../middlewares/authorize';
import * as purchases from './purchases.service';

/** FR-PUR: purchases with price tagging and approval. */
export const purchasesRouter = Router();

purchasesRouter.get('/', authorize('purchases', 'view'), async (req, res) => {
  const { data, meta } = await purchases.listPurchases(req.query);
  ok(res, data, { meta });
});

purchasesRouter.get('/price-history', authorize('purchases', 'view'), async (req, res) => {
  ok(res, await purchases.priceHistory(req.query as never));
});

purchasesRouter.get('/:id', authorize('purchases', 'view'), async (req, res) => {
  ok(res, await purchases.getPurchase(idParam(req)));
});

/** FR-PUR-01: the optional attachment, served as the file itself. */
purchasesRouter.get('/:id/attachment', authorize('purchases', 'view'), async (req, res) => {
  const file = await purchases.getPurchaseAttachmentFile(idParam(req));
  const ascii = file.fileName.replace(/[^\x20-\x7e]|["\\]/g, '_');
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Length', String(file.data.length));
  res.setHeader(
    'Content-Disposition',
    `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
  );
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(file.data);
});

purchasesRouter.put('/:id/attachment', authorize('purchases', 'edit'), async (req, res) => {
  ok(
    res,
    await purchases.savePurchaseAttachment(idParam(req), req.body, req.auth!, auditMeta(req)),
    { message: 'Attachment saved' },
  );
});

purchasesRouter.delete('/:id/attachment', authorize('purchases', 'edit'), async (req, res) => {
  ok(res, await purchases.removePurchaseAttachment(idParam(req), req.auth!, auditMeta(req)), {
    message: 'Attachment removed',
  });
});

purchasesRouter.post('/', authorize('purchases', 'create'), async (req, res) => {
  ok(res, await purchases.createPurchase(req.body, req.auth!, auditMeta(req)), {
    status: 201,
    message: 'Purchase saved as draft',
  });
});

purchasesRouter.put('/:id', authorize('purchases', 'edit'), async (req, res) => {
  ok(res, await purchases.updatePurchase(idParam(req), req.body, req.auth!, auditMeta(req)), {
    message: 'Purchase saved',
  });
});

purchasesRouter.delete('/:id', authorize('purchases', 'create'), async (req, res) => {
  await purchases.deleteDraftPurchase(idParam(req), req.auth!, auditMeta(req));
  ok(res, null, { message: 'Draft discarded' });
});

purchasesRouter.post('/:id/submit', authorize('purchases', 'create'), async (req, res) => {
  ok(res, await purchases.submitPurchase(idParam(req), req.auth!, auditMeta(req)), {
    message: 'Sent for approval',
  });
});

purchasesRouter.post('/:id/approve', authorize('purchases', 'approve'), async (req, res) => {
  ok(res, await purchases.approvePurchase(idParam(req), req.auth!, auditMeta(req)), {
    message: 'Purchase approved; stock added',
  });
});

purchasesRouter.post('/:id/reject', authorize('purchases', 'approve'), async (req, res) => {
  const { reason } = parse(reasonSchema, req.body);
  ok(res, await purchases.rejectPurchase(idParam(req), reason, req.auth!, auditMeta(req)), {
    message: 'Purchase rejected',
  });
});

/** Admin only by default (SRS 4.12: delete or reverse records). */
purchasesRouter.post('/:id/reverse', authorize('purchases', 'delete'), async (req, res) => {
  const { reason } = parse(reasonSchema, req.body);
  ok(res, await purchases.reversePurchase(idParam(req), reason, req.auth!, auditMeta(req)), {
    message: 'Purchase reversed',
  });
});
