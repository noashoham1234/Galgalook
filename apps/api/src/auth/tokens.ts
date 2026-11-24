import { createHash, randomBytes } from 'node:crypto';
import { errors, jwtVerify, SignJWT } from 'jose';
import { AUTH_RULES, USER_ROLES, type UserRole } from '@galgalook/shared';

/**
 * Access token: a short-lived signed JWT (HS256) that the client keeps in memory
 * and sends as "Authorization: Bearer ...". It names the user and the session;
 * the guard still checks the session in the database on every request, so a
 * logout or deactivation takes effect immediately.
 */
export interface AccessTokenClaims {
  userId: string;
  sessionId: string;
  role: UserRole;
}

const ISSUER = 'galgalook-api';
const AUDIENCE = 'galgalook';

const key = (secret: string) => new TextEncoder().encode(secret);

export const ACCESS_TOKEN_SECONDS = AUTH_RULES.accessTokenMinutes * 60;

export function signAccessToken(claims: AccessTokenClaims, secret: string): Promise<string> {
  return new SignJWT({ sid: claims.sessionId, role: claims.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_SECONDS}s`)
    .sign(key(secret));
}

/** Returns the claims, or null when the token is missing, expired, forged or malformed. */
export async function verifyAccessToken(token: string, secret: string): Promise<AccessTokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, key(secret), { issuer: ISSUER, audience: AUDIENCE, algorithms: ['HS256'] });
    const role = payload.role;
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') return null;
    if (typeof role !== 'string' || !(USER_ROLES as readonly string[]).includes(role)) return null;
    return { userId: payload.sub, sessionId: payload.sid, role: role as UserRole };
  } catch (error) {
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}

/** A new random refresh token (sent to the client) and its SHA-256 hash (stored). */
export function newRefreshToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashRefreshToken(token) };
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
