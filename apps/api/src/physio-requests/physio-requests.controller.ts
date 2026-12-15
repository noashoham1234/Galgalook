import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  changePhysioRequestSchema,
  createPhysioRequestSchema,
  REPORT_PERIODS,
  type PhysioRequestStats,
  type PhysioRequestView,
  type ReportPeriod,
} from '@galgalook/shared';
import type { z } from 'zod';
import { CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { PhysioRequestsService } from './physio-requests.service.ts';

/**
 * "פניות לפיזיותרפיה" (2026-12-14). Viewing needs a login (a physiotherapist sees only the departments
 * they starred – in the service); sending: management; the steps: physiotherapist + physio manager.
 */
@Controller('physio-requests')
export class PhysioRequestsController {
  constructor(private readonly requests: PhysioRequestsService) {}

  @Get()
  list(
    @CurrentAuth() auth: AuthContext,
    @Query('tab') tab?: string,
    @Query('mine') mine?: string,
    @Query('patientId') patientId?: string,
  ): Promise<PhysioRequestView[]> {
    return this.requests.list(auth, { tab: tab === 'done' ? 'done' : tab === 'all' ? 'all' : 'open', mine: mine === '1', patientId: patientId || undefined });
  }

  /** Statistics of a calendar period (the same numbers as the "פניות לפיזיותרפיה" report). */
  @Get('stats')
  stats(@Query('year') year?: string, @Query('period') period?: string, @Query('department') department?: string): Promise<PhysioRequestStats> {
    const y = Number(year);
    if (!Number.isInteger(y) || y < 2000 || y > 2100 || !REPORT_PERIODS.includes(period as ReportPeriod)) {
      throw new BadRequestException('יש לבחור שנה ותקופה.');
    }
    return this.requests.stats(y, period as ReportPeriod, department);
  }

  /** One request with all its steps ("חלון הפנייה", from the list or the bell) – the same visibility as the list. */
  @Get(':id')
  one(@CurrentAuth() auth: AuthContext, @Param('id') id: string): Promise<PhysioRequestView> {
    return this.requests.one(auth, id);
  }

  @RequirePermission('physioRequests.send')
  @Post()
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createPhysioRequestSchema)) body: z.output<typeof createPhysioRequestSchema>,
  ): Promise<PhysioRequestView> {
    return this.requests.create(auth, body);
  }

  @RequirePermission('physioRequests.handle')
  @Post(':id/status')
  @HttpCode(200)
  change(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(changePhysioRequestSchema)) body: z.output<typeof changePhysioRequestSchema>,
  ): Promise<PhysioRequestView> {
    return this.requests.change(auth, id, body);
  }
}
