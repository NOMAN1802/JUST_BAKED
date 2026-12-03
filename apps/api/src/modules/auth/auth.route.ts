import { Router, type CookieOptions, type Response } from 'express';
import { changePasswordSchema, loginSchema, type LoginResult } from '@jb/contracts';
import { env } from '../../config/env';
import { auditMeta } from '../../lib/audit';
import { ok, parse } from '../../lib/http';
import { authenticate } from '../../middlewares/authenticate';
import { failureLimit } from '../../middlewares/rateLimit';
import * as auth from './auth.service';

export const REFRESH_COOKIE = 'jb_rt';

const cookieOptions = (expires?: Date): CookieOptions => ({
  httpOnly: true,
  secure: env().NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/api/v1/auth',
  ...(expires ? { expires } : {}),
});

const sendTokens = (res: Response, tokens: auth.IssuedTokens) => {
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, cookieOptions(tokens.refreshExpiresAt));
  const body: LoginResult = {
    accessToken: tokens.accessToken,
    expiresIn: tokens.expiresIn,
    user: tokens.user,
  };
  ok(res, body);
};

export const authRouter = Router();

/** NFR-05: per-IP cap on failed logins (password spraying across accounts; bcrypt load). */
const loginLimit = failureLimit({ max: 20, windowMs: 15 * 60_000 });

authRouter.post('/login', loginLimit, async (req, res) => {
  sendTokens(res, await auth.login(parse(loginSchema, req.body), auditMeta(req)));
});

authRouter.post('/refresh', async (req, res) => {
  try {
    sendTokens(res, await auth.refresh(req.cookies?.[REFRESH_COOKIE]));
  } catch (e) {
    res.clearCookie(REFRESH_COOKIE, cookieOptions());
    throw e;
  }
});

authRouter.post('/logout', authenticate, async (req, res) => {
  await auth.logout(req.auth!.sessionId, auditMeta(req));
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
  ok(res, null, { message: 'Logged out' });
});

authRouter.get('/me', authenticate, async (req, res) => {
  ok(res, await auth.me(req.auth!.userId));
});

authRouter.post('/change-password', authenticate, async (req, res) => {
  await auth.changePassword(
    req.auth!.userId,
    req.auth!.sessionId,
    parse(changePasswordSchema, req.body),
    auditMeta(req),
  );
  ok(res, null, { message: 'Password changed' });
});
