import { Router } from 'express';
import type { ApiSuccess, Health } from '@jb/contracts';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const body: ApiSuccess<Health> = {
    success: true,
    data: {
      status: 'ok',
      service: 'just-baked-api',
      version: '0.0.0',
      time: new Date().toISOString(),
    },
  };
  res.json(body);
});
