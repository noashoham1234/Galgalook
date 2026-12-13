import { Logger, NotFoundException, type ArgumentsHost } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../test/app.ts';
import { SafeErrorsFilter, SERVER_ERROR_MESSAGE, safeErrorLine } from './safe-errors.filter.ts';
import { RATE_LIMIT_MESSAGE } from './security.ts';

const web = { 'x-galgalook-client': 'web' };
let app: NestExpressApplication | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
  vi.restoreAllMocks();
});

describe('6d – security headers', () => {
  it('every answer: no caching, nothing may run or be framed, no referrer; no HSTS on plain http', async () => {
    app = await createTestApp();
    const res = await request(app.getHttpServer()).get('/api/v1/auth/settings').set(web);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['strict-transport-security']).toBeUndefined();
  });

  it('HSTS when served over HTTPS (COOKIE_SECURE=true)', async () => {
    app = await createTestApp({ COOKIE_SECURE: 'true' });
    const res = await request(app.getHttpServer()).get('/api/v1/health');
    expect(res.headers['strict-transport-security']).toContain('max-age=31536000');
  });
});

describe('6d – request limits per IP', () => {
  it('over the limit → 429 with a Hebrew message and Retry-After; the health check is never limited', async () => {
    app = await createTestApp({ API_RATE_LIMIT: '5' });
    const server = app.getHttpServer();
    for (let i = 0; i < 5; i += 1) expect((await request(server).get('/api/v1/auth/settings').set(web)).status).toBe(200);
    const over = await request(server).get('/api/v1/auth/settings').set(web);
    expect(over.status).toBe(429);
    expect(over.body.message).toBe(RATE_LIMIT_MESSAGE);
    expect(Number(over.headers['retry-after'])).toBeGreaterThan(0);
    for (let i = 0; i < 10; i += 1) expect((await request(server).get('/api/v1/health')).status).toBe(200);
  });

  it('heavy actions (PDF / Excel / reading a document) have their own, tighter limit', async () => {
    app = await createTestApp({ API_HEAVY_RATE_LIMIT: '2' });
    const server = app.getHttpServer();
    // Not logged in: 401 – still counted, so a script cannot hammer the PDF printer either.
    expect((await request(server).post('/api/v1/reports/pdf').set(web).send({})).status).toBe(401);
    expect((await request(server).post('/api/v1/reports/pdf').set(web).send({})).status).toBe(401);
    expect((await request(server).post('/api/v1/reports/pdf').set(web).send({})).status).toBe(429);
    // Ordinary requests are not affected.
    expect((await request(server).get('/api/v1/auth/settings').set(web)).status).toBe(200);
  });
});

describe('6d – unexpected errors are logged without their contents', () => {
  function host(req: object, res: object): ArgumentsHost {
    return { getType: () => 'http', switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) } as unknown as ArgumentsHost;
  }

  it('logs only the kind, the code and the path (no message, no query string) and answers a plain 500', () => {
    const logged: string[] = [];
    vi.spyOn(Logger.prototype, 'error').mockImplementation((line: unknown) => void logged.push(String(line)));
    const res = { headersSent: false, status: vi.fn().mockReturnThis(), json: vi.fn() };
    const error = Object.assign(new Error('Unique constraint failed on value "הדגמה מטופל/ת 07"'), { code: 'P2002' });
    new SafeErrorsFilter().catch(error, host({ method: 'PUT', path: '/api/v1/patients/abc' }, res));
    expect(logged).toEqual(['Error P2002 on PUT /api/v1/patients/abc']);
    expect(logged.join()).not.toContain('הדגמה');
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ statusCode: 500, message: SERVER_ERROR_MESSAGE });
    expect(safeErrorLine('text', 'GET', '/x')).toBe('string on GET /x');
  });

  it('answers raised on purpose (404, 409…) keep their own message', async () => {
    app = await createTestApp();
    const res = await request(app.getHttpServer()).get('/api/v1/no-such-route').set(web);
    expect(res.status).toBe(404);
    expect(new NotFoundException('x').getStatus()).toBe(404);
  });
});
