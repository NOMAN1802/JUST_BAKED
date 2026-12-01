import type { ApiSuccess, LoginResult } from '@jb/contracts';

const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

export type RefreshOutcome =
  { ok: true; data: LoginResult } | { ok: false; code?: string; message?: string };

let inFlight: Promise<RefreshOutcome> | null = null;

/**
 * Exchanges the httpOnly refresh cookie for a new access token. Calls made at the same time share
 * one request, because the server rotates the cookie and a second request would fail.
 */
export const refreshSession = (): Promise<RefreshOutcome> => {
  inFlight ??= (async (): Promise<RefreshOutcome> => {
    try {
      const res = await fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include' });
      const body = (await res.json().catch(() => null)) as
        (ApiSuccess<LoginResult> & { code?: string; message?: string }) | null;
      if (res.ok && body?.success) return { ok: true, data: body.data };
      return { ok: false, code: body?.code, message: body?.message };
    } catch {
      return { ok: false, message: 'Cannot reach the server' };
    }
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
};
