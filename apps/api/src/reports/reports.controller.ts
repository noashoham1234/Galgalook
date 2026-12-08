import { Controller, Get, NotFoundException, Query } from '@nestjs/common';
import { reportQuerySchema, type ReportQuery, type ReportView } from '@galgalook/shared';
import { CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { buildReport, ReportDepartmentNotFound } from './report-builder.ts';

/**
 * "דוחות" (Phase 6a): `GET /reports?kind&year&period&departmentId` – reports.view (all three
 * roles). Reading only; nothing is written. No patient detail in any report.
 */
@RequirePermission('reports.view')
@Controller('reports')
export class ReportsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async report(@CurrentAuth() auth: AuthContext, @Query(new ZodValidationPipe(reportQuerySchema)) query: ReportQuery): Promise<ReportView> {
    try {
      return await buildReport(this.prisma, query, auth.userId);
    } catch (error) {
      if (error instanceof ReportDepartmentNotFound) throw new NotFoundException(error.message);
      throw error;
    }
  }
}
