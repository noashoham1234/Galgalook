import { Body, Controller, Get, HttpCode, NotFoundException, Post, Query } from '@nestjs/common';
import { reportFileName, reportQuerySchema, type ReportExcelFile, type ReportExportFormat, type ReportQuery, type ReportView } from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import { CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { buildReport, ReportDepartmentNotFound } from './report-builder.ts';
import { reportToExcel } from './report-excel.ts';

/**
 * "דוחות" (Phase 6a / 6b) – reports.view (all three roles). `GET /reports` builds a report (read
 * only). `POST /reports/excel` returns it as an Excel file and `POST /reports/printed` records a
 * print / "שמירה כ-PDF" – both write the audit log (who, which report, which period). No patient
 * detail in any report.
 */
@RequirePermission('reports.view')
@Controller('reports')
export class ReportsController {
  constructor(private readonly prisma: PrismaService) {}

  private async build(query: ReportQuery, auth: AuthContext): Promise<ReportView> {
    try {
      return await buildReport(this.prisma, query, auth.userId);
    } catch (error) {
      if (error instanceof ReportDepartmentNotFound) throw new NotFoundException(error.message);
      throw error;
    }
  }

  private audit(auth: AuthContext, view: ReportView, format: ReportExportFormat) {
    return writeAudit(this.prisma, {
      actorId: auth.userId,
      action: 'report.exported',
      entityType: 'report',
      entityId: view.kind,
      after: { kind: view.kind, title: view.title, year: view.year, period: view.period, periodLabel: view.periodLabel, department: view.department?.name ?? null, format },
    });
  }

  @Get()
  report(@CurrentAuth() auth: AuthContext, @Query(new ZodValidationPipe(reportQuerySchema)) query: ReportQuery): Promise<ReportView> {
    return this.build(query, auth);
  }

  @Post('excel')
  @HttpCode(200)
  async excel(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(reportQuerySchema)) query: ReportQuery): Promise<ReportExcelFile> {
    const view = await this.build(query, auth);
    const settings = await this.prisma.institutionSettings.findFirst({ select: { name: true } });
    const bytes = await reportToExcel(view, settings?.name ?? null);
    await this.audit(auth, view, 'xlsx');
    return { fileName: reportFileName(view, 'xlsx'), contentBase64: bytes.toString('base64') };
  }

  @Post('printed')
  @HttpCode(204)
  async printed(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(reportQuerySchema)) query: ReportQuery): Promise<void> {
    await this.audit(auth, await this.build(query, auth), 'print');
  }
}
