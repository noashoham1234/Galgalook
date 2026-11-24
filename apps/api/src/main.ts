import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.ts';
import { loadConfig } from './config/env.ts';

/** All endpoints live under a versioned prefix, e.g. /api/v1/health. */
export const API_PREFIX = 'api/v1';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const app = await NestFactory.create(AppModule.forRoot(config));
  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();
  await app.listen(config.port, config.host);
  Logger.log(`GalgaLook API ready at http://localhost:${config.port}/${API_PREFIX}`, 'Bootstrap');
}

void bootstrap();
