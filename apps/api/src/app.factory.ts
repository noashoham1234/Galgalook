import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.ts';
import type { AppConfig } from './config/env.ts';

/** All endpoints live under a versioned prefix, e.g. /api/v1/health. */
export const API_PREFIX = 'api/v1';

/** Builds the configured application (used by main.ts and by the API tests). */
export async function createApp(config: AppConfig, options: { logger?: boolean } = {}): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config), {
    logger: options.logger === false ? false : undefined,
  });
  app.setGlobalPrefix(API_PREFIX);
  // Requests arrive through a proxy on this computer (the web dev server, or a
  // reverse proxy in production): take the client IP from X-Forwarded-For only
  // when the proxy is local, for the login rate limit.
  app.set('trust proxy', 'loopback');
  app.disable('x-powered-by');
  app.enableShutdownHooks();
  return app;
}
