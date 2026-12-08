import { createApp } from './app';
import { loadEnv } from './config/env';
import { connectDb } from './lib/prisma';

/**
 * Entry for the Vercel deployment: the same Express app as `server.ts`, exported instead of
 * listening. `api/index.mjs` at the repo root re-exports it as the serverless function.
 */
const env = loadEnv();
connectDb(env.DATABASE_URL);

export default createApp(env);
