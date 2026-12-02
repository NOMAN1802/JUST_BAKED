import { Router } from 'express';
import { auditMeta } from '../../lib/audit';
import { idParam, ok } from '../../lib/http';
import { authorize } from '../../middlewares/authorize';
import * as sales from './sales.service';

/** FR-SAL: sales import (file, manual, API), item mapping and the import log. */
export const salesRouter = Router();

salesRouter.post('/import/preview', authorize('salesImport', 'create'), async (req, res) => {
  ok(res, await sales.previewFile(req.body));
});

salesRouter.post('/import', authorize('salesImport', 'create'), async (req, res) => {
  const run = await sales.importFile(req.body, req.auth!, auditMeta(req));
  ok(res, run, {
    status: 201,
    message: `Imported ${run.imported} line${run.imported === 1 ? '' : 's'}`,
  });
});

salesRouter.post('/manual', authorize('salesImport', 'create'), async (req, res) => {
  ok(res, await sales.enterManualSales(req.body, req.auth!, auditMeta(req)), {
    status: 201,
    message: 'Sales saved',
  });
});

salesRouter.get('/sync', authorize('salesImport', 'view'), async (_req, res) => {
  ok(res, await sales.syncStatus());
});

/** FR-SAL-01: "Sync now". */
salesRouter.post('/sync', authorize('salesImport', 'create'), async (req, res) => {
  ok(res, await sales.syncSales(req.auth!, auditMeta(req)), { message: 'Sync finished' });
});

salesRouter.get('/runs', authorize('salesImport', 'view'), async (req, res) => {
  const { data, meta } = await sales.listRuns(req.query);
  ok(res, data, { meta });
});

salesRouter.get('/runs/:id', authorize('salesImport', 'view'), async (req, res) => {
  ok(res, await sales.getRun(idParam(req)));
});

/** FR-SAL-09: download the rows that failed, to fix and import again. */
salesRouter.get('/runs/:id/errors.csv', authorize('salesImport', 'view'), async (req, res) => {
  res
    .type('text/csv')
    .attachment('sales-errors.csv')
    .send(await sales.errorRowsCsv(idParam(req)));
});

salesRouter.get('/unmapped', authorize('salesImport', 'view'), async (_req, res) => {
  ok(res, await sales.unmappedItems());
});

salesRouter.get('/mappings', authorize('salesImport', 'view'), async (_req, res) => {
  ok(res, await sales.listMappings());
});

salesRouter.post('/mappings', authorize('salesImport', 'edit'), async (req, res) => {
  const r = await sales.createMapping(req.body, req.auth!, auditMeta(req));
  ok(res, r, {
    status: 201,
    message: r.imported
      ? `Mapped; ${r.imported} waiting line${r.imported === 1 ? '' : 's'} imported`
      : 'Mapped',
  });
});

salesRouter.get('/column-mappings', authorize('salesImport', 'view'), async (_req, res) => {
  ok(res, await sales.listColumnMappings());
});
