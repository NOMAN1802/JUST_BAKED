import type { RequestHandler } from 'express';
import type { ApiError } from '@jb/contracts';

export const notFound: RequestHandler = (req, res) => {
  const body: ApiError = { success: false, message: `Not found: ${req.method} ${req.originalUrl}` };
  res.status(404).json(body);
};
