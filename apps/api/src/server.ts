import { createApp } from './app';
import { loadEnv } from './config/env';
import { connectDb } from './lib/prisma';

const env = loadEnv();
connectDb(env.DATABASE_URL);
const app = createApp(env);

app.listen(env.API_PORT, () => {
  console.info(`[api] listening on http://localhost:${env.API_PORT}/api/v1 (${env.NODE_ENV})`);
});
