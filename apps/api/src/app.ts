import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Env } from './config/env';
import { errorHandler } from './middlewares/errorHandler';
import { notFound } from './middlewares/notFound';
import { apiRouter } from './routes';

export const createApp = (env: Pick<Env, 'CORS_ORIGIN' | 'TRUST_PROXY'>): Express => {
  const app = express();

  app.disable('x-powered-by');
  if (env.TRUST_PROXY) app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN.split(','), credentials: true }));
  // NFR-05: small JSON bodies everywhere; only sales file imports (FR-SAL-02) and the purchase
  // attachment (FR-PUR-01, at most 5 MB, so about 6.7 MB as base64) carry a file as base64.
  const fileJson = express.json({ limit: '10mb' });
  const attachmentJson = express.json({ limit: '8mb' });
  const json = express.json({ limit: '1mb' });
  app.use((req, res, next) =>
    (req.path.startsWith('/api/v1/sales/import')
      ? fileJson
      : /^\/api\/v1\/purchases\/[^/]+\/attachment$/.test(req.path)
        ? attachmentJson
        : json)(req, res, next),
  );
  app.use(cookieParser());

  app.use('/api/v1', apiRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
};
