import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.ts';
import { SafeErrorsFilter } from './security/safe-errors.filter.ts';
import { rateLimits, securityHeaders } from './security/security.ts';
import type { AppConfig } from './config/env.ts';

/** All endpoints live under a versioned prefix, e.g. /api/v1/health. */
export const API_PREFIX = 'api/v1';

/** Builds the configured application (used by main.ts and by the API tests). */
export async function createApp(config: AppConfig, options: { logger?: boolean } = {}): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config), {
    logger: options.logger === false ? false : undefined,
    bodyParser: false,
  });
  // JSON only. 6 MB: the institution settings carry images (logo ≤ 1 MB, background ≤ 3 MB, as base64).
  app.useBodyParser('json', { limit: '6mb' });
  app.setGlobalPrefix(API_PREFIX);
  // Requests arrive through a proxy on this computer (the web dev server, or a
  // reverse proxy in production): take the client IP from X-Forwarded-For only
  // when the proxy is trusted (TRUST_PROXY: this computer by default; the private Docker network in
  // production), for the login and request limits.
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  // Phase 6d: security headers + no caching, request limits per IP, and errors logged without their contents.
  app.use(securityHeaders({ https: config.cookieSecure }));
  app.use(rateLimits({ perMinute: config.apiRateLimit, heavyPerMinute: config.apiHeavyRateLimit, secret: config.jwtAccessSecret }));
  app.useGlobalFilters(new SafeErrorsFilter(app.getHttpAdapter()));
  app.enableShutdownHooks();
  return app;
}
