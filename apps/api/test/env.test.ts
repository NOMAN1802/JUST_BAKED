import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env';

const base = { DATABASE_URL: 'postgresql://x', JWT_ACCESS_SECRET: 'a-secret-of-16-chars+' };

describe('environment (NFR-05)', () => {
  it('reads TRUST_PROXY=false as false (a plain coerce would read it as true)', () => {
    expect(parseEnv({ ...base, TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(false);
    expect(parseEnv({ ...base, TRUST_PROXY: '0' }).TRUST_PROXY).toBe(false);
    expect(parseEnv({ ...base }).TRUST_PROXY).toBe(false);
    expect(parseEnv({ ...base, TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true);
    expect(() => parseEnv({ ...base, TRUST_PROXY: 'yes' })).toThrow(/TRUST_PROXY/);
  });

  it('wants a 32-character JWT secret in production', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'production' })).toThrow(/32 characters/);
  });
});
