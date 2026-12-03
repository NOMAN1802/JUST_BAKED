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
  // NFR-05: small JSON bodies everywhere; only sales file imports carry a file as base64 (FR-SAL-02).
  const fileJson = express.json({ limit: '10mb' });
  const json = express.json({ limit: '1mb' });
  app.use((req, res, next) =>
    (req.path.startsWith('/api/v1/sales/import') ? fileJson : json)(req, res, next),
  );
  app.use(cookieParser());

  app.use('/api/v1', apiRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
};
