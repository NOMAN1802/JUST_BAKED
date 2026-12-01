import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import type { ApiError } from '@jb/contracts';
import { Prisma } from '@jb/db';
import { DomainError } from '@jb/domain';
import { AppError } from '../utils/AppError';

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    const body: ApiError = {
      success: false,
      message: 'Please check the highlighted fields',
      errors: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    };
    res.status(400).json(body);
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
    return;
  }

  if (err instanceof DomainError) {
    res
      .status(422)
      .json({ success: false, message: err.message, code: err.code, details: err.details });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    res.status(409).json({
      success: false,
      message: 'A record with these details already exists',
      code: 'DUPLICATE',
    });
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ success: false, message: 'Malformed JSON body' } satisfies ApiError);
    return;
  }

  console.error(err);
  res.status(500).json({ success: false, message: 'Something went wrong' } satisfies ApiError);
};
