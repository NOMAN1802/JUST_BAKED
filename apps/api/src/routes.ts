import { Router } from 'express';
import { authenticate } from './middlewares/authenticate';
import { auditRouter } from './modules/audit/audit.route';
import { authRouter } from './modules/auth/auth.route';
import { healthRouter } from './modules/health/health.route';
import { orgRouter } from './modules/org/org.route';
import { reportsRouter } from './modules/reports/reports.route';
import { rolesRouter } from './modules/roles/roles.route';
import { usersRouter } from './modules/users/users.route';
import { masterRouter } from './modules/master/master.route';
import { settingsRouter } from './modules/settings/settings.route';
import { adjustmentsRouter } from './modules/adjustments/adjustments.route';
import { approvalsRouter } from './modules/approvals/approvals.route';
import { notificationsRouter } from './modules/notifications/notifications.route';
import { purchasesRouter } from './modules/purchases/purchases.route';
import { stockRouter } from './modules/stock/stock.route';
import { finishedRouter } from './modules/finished/finished.route';
import { productionRouter } from './modules/production/production.route';
import { recipesRouter } from './modules/recipes/recipes.route';
import { leftoversRouter } from './modules/leftovers/leftovers.route';
import { oilRouter } from './modules/oil/oil.route';
import { costingRouter } from './modules/costing/costing.route';
import { salesRouter } from './modules/sales/sales.route';
import { internalRouter } from './modules/costing/internal.route';

/** Every module router is mounted here under /api/v1. Everything after `authenticate` needs a login. */
export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
/** Worker-only endpoints, guarded by WORKER_TOKEN instead of a user session. */
apiRouter.use('/internal', internalRouter);

apiRouter.use(authenticate);
apiRouter.use('/org', orgRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/roles', rolesRouter);
apiRouter.use('/audit-logs', auditRouter);
apiRouter.use('/reports', reportsRouter);
apiRouter.use('/master', masterRouter);
apiRouter.use('/settings', settingsRouter);
apiRouter.use('/purchases', purchasesRouter);
apiRouter.use('/adjustments', adjustmentsRouter);
apiRouter.use('/stock', stockRouter);
apiRouter.use('/recipes', recipesRouter);
apiRouter.use('/production', productionRouter);
apiRouter.use('/finished-stock', finishedRouter);
apiRouter.use('/oil-batches', oilRouter);
apiRouter.use('/leftovers', leftoversRouter);
apiRouter.use('/costing', costingRouter);
apiRouter.use('/sales', salesRouter);
apiRouter.use('/approvals', approvalsRouter);
apiRouter.use('/notifications', notificationsRouter);
