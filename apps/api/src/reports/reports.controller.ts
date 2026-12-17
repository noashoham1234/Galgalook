import { Body, Controller, ForbiddenException, Get, HttpCode, NotFoundException, Post, Query, ServiceUnavailableException } from '@nestjs/common';
import {
  can,
  FORBIDDEN_MESSAGE,
  REPORT_MESSAGES,
  reportFileName,
  reportQuerySchema,
  type ReportExcelFile,
  type ReportExportFormat,
  type ReportPdfFile,
  type ReportQuery,
  type ReportView,
} from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import { AllowSeniorManagement, CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { PdfService, PdfUnavailableError } from './pdf.service.ts';
import { buildReport, ReportDepartmentNotFound } from './report-builder.ts';
import { reportToExcel } from './report-excel.ts';
import { reportToHtml } from './report-html.ts';

/**
 * "דוחות" (Phase 6a / 6b) – reports.view (all three roles; the screen is on computers only).
 * `GET /reports` builds a report; `POST /reports/excel` and `POST /reports/pdf` return it as a file;
 * `POST /reports/printed` records the browser's print window. Every file / print is audited
 * (`report.exported`: who, which report, which period, the format, with or without patient names).
 * A report with "כולל שמות מטופלים" is audited also when it is only shown (`report.viewed_with_names`);
 * without that option no report holds any identifying detail.
 */
@AllowSeniorManagement()
@RequirePermission('reports.view')
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pdf: PdfService,
  ) {}

  private async build(query: ReportQuery, auth: AuthContext): Promise<ReportView> {
    // "כולל שמות מטופלים" – never for "הנהלה בכירה" (2026-12-17).
    if (query.includeNames && !can(auth.role, 'reports.names')) throw new ForbiddenException(FORBIDDEN_MESSAGE);
    try {
      return await buildReport(this.prisma, query, auth.userId);
    } catch (error) {
      if (error instanceof ReportDepartmentNotFound) throw new NotFoundException(error.message);
      throw error;
    }
  }

  private audit(auth: AuthContext, view: ReportView, action: 'report.exported' | 'report.viewed_with_names', format: ReportExportFormat | 'screen') {
    return writeAudit(this.prisma, {
      actorId: auth.userId,
      action,
      entityType: 'report',
      entityId: view.kind,
      after: {
        kind: view.kind,
        title: view.title,
        year: view.year,
        period: view.period,
        periodLabel: view.periodLabel,
        department: view.department?.name ?? null,
        format,
        includesNames: view.includesNames,
      },
    });
  }

  private async institution() {
    return this.prisma.institutionSettings.findFirst({ select: { name: true, logo: true, logoMime: true } });
  }

  @Get()
  async report(@CurrentAuth() auth: AuthContext, @Query(new ZodValidationPipe(reportQuerySchema)) query: ReportQuery): Promise<ReportView> {
    const view = await this.build(query, auth);
    if (view.includesNames) await this.audit(auth, view, 'report.viewed_with_names', 'screen');
    return view;
  }

  @Post('excel')
  @HttpCode(200)
  async excel(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(reportQuerySchema)) query: ReportQuery): Promise<ReportExcelFile> {
    const view = await this.build(query, auth);
    const settings = await this.institution();
    const bytes = await reportToExcel(view, {
      name: settings?.name ?? null,
      logo: settings?.logo && settings.logoMime ? { bytes: settings.logo, mime: settings.logoMime } : null,
    });
    await this.audit(auth, view, 'report.exported', 'xlsx');
    return { fileName: reportFileName(view, 'xlsx'), contentBase64: bytes.toString('base64') };
  }

  @Post('pdf')
  @HttpCode(200)
  async pdfFile(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(reportQuerySchema)) query: ReportQuery): Promise<ReportPdfFile> {
    const view = await this.build(query, auth);
    const settings = await this.institution();
    const html = reportToHtml(view, {
      name: settings?.name ?? null,
      logo: settings?.logo && settings.logoMime ? `data:${settings.logoMime};base64,${Buffer.from(settings.logo).toString('base64')}` : null,
    });
    let bytes: Buffer;
    try {
      bytes = await this.pdf.render(html);
    } catch (error) {
      if (error instanceof PdfUnavailableError) throw new ServiceUnavailableException(REPORT_MESSAGES.pdfUnavailable);
      throw error;
    }
    await this.audit(auth, view, 'report.exported', 'pdf');
    return { fileName: reportFileName(view, 'pdf'), contentBase64: bytes.toString('base64') };
  }

  @Post('printed')
  @HttpCode(204)
  async printed(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(reportQuerySchema)) query: ReportQuery): Promise<void> {
    await this.audit(auth, await this.build(query, auth), 'report.exported', 'print');
  }
}
