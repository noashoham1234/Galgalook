import { describe, expect, it } from 'vitest';
import { parseConfig } from './env.ts';

describe('parseConfig', () => {
  it('accepts a valid configuration and defaults the port', () => {
    expect(parseConfig({ DATABASE_URL: 'postgresql://u:p@localhost:5432/db' })).toEqual({
      databaseUrl: 'postgresql://u:p@localhost:5432/db',
      port: 3000,
      host: '127.0.0.1',
    });
  });

  it('explains how to fix a missing database URL', () => {
    expect(() => parseConfig({})).toThrow(/DATABASE_URL[\s\S]*npm run setup:env/);
  });

  it('rejects an invalid port', () => {
    expect(() => parseConfig({ DATABASE_URL: 'postgresql://x', API_PORT: 'abc' })).toThrow(/API_PORT/);
  });
});
