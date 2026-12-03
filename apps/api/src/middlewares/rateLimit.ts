import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError';

interface Window {
  count: number;
  resetAt: number;
}

const stores = new Set<Map<string, Window>>();

/**
 * NFR-05: caps failed requests per client IP in a fixed window (in memory; one API process).
 * Only responses with status >= 400 count, so many staff behind one office IP can still log in;
 * once the cap is reached every request from that IP gets 429 until the window ends.
 */
export const failureLimit = (opts: { max: number; windowMs: number }): RequestHandler => {
  const hits = new Map<string, Window>();
  stores.add(hits);
  return (req, res, next) => {
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    let w = hits.get(key);
    if (!w || w.resetAt <= now) {
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      w = { count: 0, resetAt: now + opts.windowMs };
      hits.set(key, w);
    }
    if (w.count >= opts.max) {
      res.setHeader('Retry-After', String(Math.ceil((w.resetAt - now) / 1000)));
      throw new AppError(
        429,
        'Too many failed attempts from this device. Try again later',
        'TOO_MANY_ATTEMPTS',
      );
    }
    const window = w;
    res.on('finish', () => {
      if (res.statusCode >= 400) window.count += 1;
    });
    next();
  };
};

/** Clears every limiter (tests). */
export const resetRateLimits = () => {
  for (const s of stores) s.clear();
};
