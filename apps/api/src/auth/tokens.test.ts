import { describe, expect, it } from 'vitest';
import { LoginRateLimiter } from './login-rate-limiter.ts';
import { hashRefreshToken, newRefreshToken, signAccessToken, verifyAccessToken } from './tokens.ts';

const secret = 's'.repeat(48);
const claims = { userId: 'u1', sessionId: 's1', role: 'physio_manager' as const };

describe('access tokens', () => {
  it('round-trips the claims', async () => {
    const token = await signAccessToken(claims, secret);
    await expect(verifyAccessToken(token, secret)).resolves.toEqual(claims);
  });

  it('rejects a token signed with another secret, or garbage', async () => {
    const token = await signAccessToken(claims, secret);
    await expect(verifyAccessToken(token, 'o'.repeat(48))).resolves.toBeNull();
    await expect(verifyAccessToken('not-a-token', secret)).resolves.toBeNull();
  });
});

describe('refresh tokens', () => {
  it('are random and stored only as a hash', () => {
    const a = newRefreshToken();
    const b = newRefreshToken();
    expect(a.token).not.toBe(b.token);
    expect(a.hash).toBe(hashRefreshToken(a.token));
    expect(a.hash).not.toContain(a.token);
  });
});

describe('LoginRateLimiter', () => {
  it('allows the limit, then asks to wait until the window ends', () => {
    let now = 0;
    const limiter = new LoginRateLimiter(3, 60_000, () => now);
    expect([limiter.hit('ip'), limiter.hit('ip'), limiter.hit('ip')]).toEqual([0, 0, 0]);
    expect(limiter.hit('ip')).toBe(60);
    expect(limiter.hit('other-ip')).toBe(0);
    now = 60_001;
    expect(limiter.hit('ip')).toBe(0);
  });
});
