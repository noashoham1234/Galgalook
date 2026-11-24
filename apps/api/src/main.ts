import { Logger } from '@nestjs/common';
import { API_PREFIX, createApp } from './app.factory.ts';
import { loadConfig } from './config/env.ts';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const app = await createApp(config);
  await app.listen(config.port, config.host);
  Logger.log(`GalgaLook API ready at http://${config.host}:${config.port}/${API_PREFIX}`, 'Bootstrap');
}

void bootstrap();
