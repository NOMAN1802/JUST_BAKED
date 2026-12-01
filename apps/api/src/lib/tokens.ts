import { createHash, randomBytes } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import { env } from '../config/env';

const secret = () => new TextEncoder().encode(env().JWT_ACCESS_SECRET);

export interface AccessClaims {
  sub: string;
  sid: string;
}

export const signAccessToken = async (claims: AccessClaims): Promise<string> =>
  new SignJWT({ sid: claims.sid })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setIssuer('just-baked')
    .setExpirationTime(`${env().ACCESS_TOKEN_TTL}s`)
    .sign(secret());

/** Returns the claims, or null when the token is missing, expired or forged. */
export const verifyAccessToken = async (token: string): Promise<AccessClaims | null> => {
  try {
    const { payload } = await jwtVerify(token, secret(), {
      issuer: 'just-baked',
      algorithms: ['HS256'],
    });
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') return null;
    return { sub: payload.sub, sid: payload.sid };
  } catch {
    return null;
  }
};

/** An opaque refresh token; only its SHA-256 hash is stored. */
export const newRefreshToken = (): { token: string; hash: string } => {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
};

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
