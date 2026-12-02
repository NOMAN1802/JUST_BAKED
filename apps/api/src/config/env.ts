import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().default(5000),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
    /** Access token lifetime in seconds. */
    ACCESS_TOKEN_TTL: z.coerce.number().int().positive().default(900),
    /** Absolute refresh-session lifetime in hours; idle timeout comes from settings. */
    REFRESH_TTL_HOURS: z.coerce.number().int().positive().default(12),
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
    TRUST_PROXY: z.coerce.boolean().default(false),
    /** Shared secret the worker sends to run scheduled jobs (month-end spreading). Unset = disabled. */
    WORKER_TOKEN: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.string().min(24, 'WORKER_TOKEN must be at least 24 characters').optional(),
    ),
  })
  .refine((e) => e.NODE_ENV !== 'production' || e.JWT_ACCESS_SECRET.length >= 32, {
    path: ['JWT_ACCESS_SECRET'],
    message: 'Use a secret of at least 32 characters in production',
  });

export type Env = z.infer<typeof envSchema>;

let current: Env | undefined;

export const loadEnv = (source: NodeJS.ProcessEnv = process.env): Env => {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment: ${z.prettifyError(parsed.error)}`);
  }
  current = parsed.data;
  return current;
};

/** The environment loaded at startup. */
export const env = (): Env => {
  if (!current) throw new Error('Environment not loaded; call loadEnv() first');
  return current;
};

/** The worker's shared secret, or null when scheduled jobs are switched off. */
export const workerToken = (): string | null =>
  current?.WORKER_TOKEN ?? (process.env.WORKER_TOKEN || null);
