import { Router } from 'express';
import { auditMeta } from '../../lib/audit';
import { idParam, ok } from '../../lib/http';
import { authorize } from '../../middlewares/authorize';
import { AppError } from '../../utils/AppError';
import * as roles from './roles.service';

export const rolesRouter = Router();

/** Readable with `roles:view`, or with `users:view` so the user form can list roles. */
rolesRouter.get('/', async (req, res) => {
  const a = req.auth!;
  if (!a.isAdmin && !a.permissions.has('roles:view') && !a.permissions.has('users:view')) {
    throw AppError.forbidden();
  }
  ok(res, await roles.listRoles());
});

rolesRouter.get('/:id', authorize('roles', 'view'), async (req, res) => {
  ok(res, await roles.getRole(idParam(req)));
});

rolesRouter.post('/', authorize('roles', 'create'), async (req, res) => {
  ok(res, await roles.createRole(req.body, auditMeta(req)), {
    status: 201,
    message: 'Role created',
  });
});

rolesRouter.patch('/:id', authorize('roles', 'edit'), async (req, res) => {
  ok(res, await roles.updateRole(idParam(req), req.body, auditMeta(req)), {
    message: 'Role updated',
  });
});

rolesRouter.delete('/:id', authorize('roles', 'delete'), async (req, res) => {
  await roles.deleteRole(idParam(req), auditMeta(req));
  ok(res, null, { message: 'Role deleted' });
});
