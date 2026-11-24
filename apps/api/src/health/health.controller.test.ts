import 'reflect-metadata';
import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.ts';
import { HealthController } from './health.controller.ts';

async function createController(queryRaw: () => Promise<unknown>): Promise<HealthController> {
  const moduleRef = await Test.createTestingModule({
    controllers: [HealthController],
    providers: [{ provide: PrismaService, useValue: { $queryRaw: vi.fn(queryRaw) } }],
  }).compile();
  return moduleRef.get(HealthController);
}

describe('HealthController', () => {
  it('reports ok when the database answers', async () => {
    const controller = await createController(async () => [{ ok: 1 }]);
    await expect(controller.check()).resolves.toEqual({ status: 'ok', database: 'ok' });
  });

  it('returns 503 when the database is unreachable', async () => {
    const controller = await createController(async () => {
      throw new Error('connection refused');
    });
    await expect(controller.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
