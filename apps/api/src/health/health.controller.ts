import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../auth/decorators.ts';
import { PrismaService } from '../prisma/prisma.service.ts';

export type HealthResponse = { status: 'ok'; database: 'ok' };

/**
 * GET /api/v1/health – reports whether the API runs and can reach the database.
 * Public (no login) and returns no data, so it is safe for monitoring.
 */
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check(): Promise<HealthResponse> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({ status: 'error', database: 'unreachable' });
    }
    return { status: 'ok', database: 'ok' };
  }
}
