import { describe, expect, it } from 'vitest';
import { parseConfig } from './env.ts';

const valid = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_ACCESS_SECRET: 'x'.repeat(48),
};

describe('parseConfig', () => {
  it('accepts a valid configuration and applies safe defaults', () => {
    expect(parseConfig(valid)).toEqual({
      databaseUrl: 'postgresql://u:p@localhost:5432/db',
      port: 3000,
      host: '127.0.0.1',
      jwtAccessSecret: 'x'.repeat(48),
      cookieSecure: false,
      loginRateLimit: 30,
      sessionHours: 12,
      rememberMeDays: 14,
      demoMode: true,
      publicAppUrl: null,
      receiptReader: null,
    });
  });

  it('receipt reading (5c): off without a key, Claude with one, the fake only outside production', () => {
    expect(parseConfig({ ...valid, ANTHROPIC_API_KEY: '' }).receiptReader).toBeNull();
    expect(parseConfig({ ...valid, ANTHROPIC_API_KEY: ' sk-test ' }).receiptReader).toEqual({ kind: 'claude', apiKey: 'sk-test' });
    // The fake wins over a real key (a test run never sends anything).
    expect(parseConfig({ ...valid, ANTHROPIC_API_KEY: 'sk-test', RECEIPT_READER: 'fake' }).receiptReader).toEqual({ kind: 'fake' });
    expect(() => parseConfig({ ...valid, NODE_ENV: 'production', COOKIE_SECURE: 'true', RECEIPT_READER: 'fake' })).toThrow(/RECEIPT_READER/);
  });

  it('reads the fixed site address for QR labels without a trailing slash', () => {
    expect(parseConfig({ ...valid, PUBLIC_APP_URL: 'https://galgalook.example.org/' }).publicAppUrl).toBe('https://galgalook.example.org');
    expect(parseConfig({ ...valid, PUBLIC_APP_URL: '' }).publicAppUrl).toBeNull();
    expect(() => parseConfig({ ...valid, PUBLIC_APP_URL: 'galgalook.example.org' })).toThrow(/PUBLIC_APP_URL/);
  });

  it('explains how to fix a missing database URL or secret', () => {
    expect(() => parseConfig({})).toThrow(/DATABASE_URL[\s\S]*JWT_ACCESS_SECRET[\s\S]*npm run setup:env/);
  });

  it('rejects a short secret and an invalid port', () => {
    expect(() => parseConfig({ ...valid, JWT_ACCESS_SECRET: 'short' })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => parseConfig({ ...valid, API_PORT: 'abc' })).toThrow(/API_PORT/);
  });

  it('requires secure cookies in production', () => {
    expect(() => parseConfig({ ...valid, NODE_ENV: 'production' })).toThrow(/COOKIE_SECURE/);
    expect(parseConfig({ ...valid, NODE_ENV: 'production', COOKIE_SECURE: 'true' }).cookieSecure).toBe(true);
  });
});
