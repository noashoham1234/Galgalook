import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.ts';

/**
 * A Prisma client for scripts and tests (the API itself uses PrismaService). Transactions may take up
 * to 20 s, like in the API: a busy computer must not fail a seed or a test setup.
 */
export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }), transactionOptions: { timeout: 20_000, maxWait: 10_000 } });
}
