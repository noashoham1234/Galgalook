import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { APP_CONFIG, type AppConfig } from '../config/env.ts';
import { PrismaClient } from '../generated/prisma/client.ts';

/**
 * Every interactive transaction may take up to 20 s (Prisma's default is 5 s): a busy or slow
 * computer must not fail an ordinary change (seen once in the browser tests, 2026-12-03). Receiving
 * chairs asks for even more (RECEIPT_TRANSACTION).
 */
export const DEFAULT_TRANSACTION_OPTIONS = { timeout: 20_000, maxWait: 10_000 } as const;

/** The single database client of the API, shared through dependency injection. */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    super({ adapter: new PrismaPg({ connectionString: config.databaseUrl }), transactionOptions: DEFAULT_TRANSACTION_OPTIONS });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
