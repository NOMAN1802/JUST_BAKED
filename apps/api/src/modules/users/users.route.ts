import { Router } from 'express';
import { resetPasswordSchema } from '@jb/contracts';
import { auditMeta } from '../../lib/audit';
import { idParam, ok, parse } from '../../lib/http';
import { authorize } from '../../middlewares/authorize';
import * as users from './users.service';

export const usersRouter = Router();

usersRouter.get('/', authorize('users', 'view'), async (req, res) => {
  const { data, meta } = await users.listUsers(req.query);
  ok(res, data, { meta });
});

usersRouter.get('/:id', authorize('users', 'view'), async (req, res) => {
  ok(res, await users.getUser(idParam(req)));
});

usersRouter.post('/', authorize('users', 'create'), async (req, res) => {
  ok(res, await users.createUser(req.body, auditMeta(req)), {
    status: 201,
    message: 'User created',
  });
});

usersRouter.patch('/:id', authorize('users', 'edit'), async (req, res) => {
  ok(res, await users.updateUser(idParam(req), req.body, auditMeta(req)), {
    message: 'User updated',
  });
});

usersRouter.post('/:id/reset-password', authorize('users', 'edit'), async (req, res) => {
  await users.resetPassword(idParam(req), parse(resetPasswordSchema, req.body), auditMeta(req));
  ok(res, null, { message: 'Password reset' });
});

usersRouter.post('/:id/unlock', authorize('users', 'edit'), async (req, res) => {
  await users.unlockUser(idParam(req), auditMeta(req));
  ok(res, null, { message: 'Account unlocked' });
});
