import type { Request, Response } from 'express';
import type { ZodType } from 'zod';
import { idSchema, type ApiSuccess, type PageMeta } from '@jb/contracts';

/** Parses input with a contract schema; a ZodError becomes a 400 in the error handler. */
export const parse = <T>(schema: ZodType<T>, data: unknown): T => schema.parse(data);

export const ok = <T>(
  res: Response,
  data: T,
  extra: { message?: string; meta?: PageMeta; status?: number } = {},
) => {
  const body: ApiSuccess<T> = { success: true, data };
  if (extra.message) body.message = extra.message;
  if (extra.meta) body.meta = extra.meta;
  res.status(extra.status ?? 200).json(body);
};

export const pageMeta = (page: number, limit: number, total: number): PageMeta => ({
  page,
  limit,
  total,
  totalPages: Math.max(1, Math.ceil(total / limit)),
});

/** The `:id` route parameter, checked to be a UUID (bad ids get a 400, not a database error). */
export const idParam = (req: Request): string => idSchema.parse(req.params.id);
