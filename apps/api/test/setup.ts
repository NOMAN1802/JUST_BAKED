import { loadEnv } from '../src/config/env';
import { connectDb } from '../src/lib/prisma';
import { TEST_DB_URL } from './testDb';

loadEnv({
  ...process.env,
  NODE_ENV: 'test',
  DATABASE_URL: TEST_DB_URL,
  JWT_ACCESS_SECRET: 'integration-test-secret-0123456789',
  BCRYPT_ROUNDS: '4',
});
connectDb(TEST_DB_URL);
