import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Req } from '@nestjs/common';
import {
  parseWheelchairQuery,
  retireWheelchairSchema,
  type Catalogs,
  type DashboardSummary,
  type Paginated,
  qrLabelsRequestSchema,
  type QrLabelChair,
  type QrLookupResult,
  type QrRotateResult,
  type Wheelchair,
  type WheelchairDetail,
  type WheelchairListItem,
} from '@galgalook/shared';
import type { Request } from 'express';
import type { z } from 'zod';
import { AllowSeniorManagement, CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { WheelchairsService } from './wheelchairs.service.ts';

/** The query string after "?" (same format as the web page URL). */
const queryString = (req: Request) => new URLSearchParams(req.originalUrl.split('?')[1] ?? '');

/** Viewing needs only a login (every role sees every chair); changes need a permission. */
@Controller('wheelchairs')
export class WheelchairsController {
  constructor(private readonly chairs: WheelchairsService) {}

  @Get()
  list(@Req() req: Request): Promise<Paginated<WheelchairListItem>> {
    return this.chairs.list(parseWheelchairQuery(queryString(req)));
  }

  /** Target of a scanned label: returns only the chair id (needs a login like every chair view). */
  @Get('by-qr/:token')
  byQrToken(@Param('token') token: string): Promise<QrLookupResult> {
    return this.chairs.findByQrToken(token);
  }

  /** Chair codes + tokens for the QR label PDF (printing needs labels.print). */
  @RequirePermission('labels.print')
  @Post('qr-labels')
  @HttpCode(200)
  qrLabels(@Body(new ZodValidationPipe(qrLabelsRequestSchema)) body: z.output<typeof qrLabelsRequestSchema>): Promise<QrLabelChair[]> {
    return this.chairs.qrLabels(body.ids);
  }

  @Get(':id')
  detail(@Param('id') id: string): Promise<WheelchairDetail> {
    return this.chairs.detail(id);
  }

  @RequirePermission('chairs.edit')
  @Post()
  create(@CurrentAuth() auth: AuthContext, @Body() body: unknown): Promise<Wheelchair> {
    return this.chairs.create(auth.userId, body);
  }

  /** Saves the whole edit form (PATCH is accepted too). */
  @RequirePermission('chairs.edit')
  @Put(':id')
  update(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: unknown): Promise<Wheelchair> {
    return this.chairs.update(auth.userId, id, body);
  }

  @RequirePermission('chairs.edit')
  @Patch(':id')
  patch(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: unknown): Promise<Wheelchair> {
    return this.chairs.update(auth.userId, id, body);
  }

  /** "החלפת ברקוד" (physio manager): the old label stops working. */
  @RequirePermission('qr.rotate')
  @Post(':id/rotate-qr')
  @HttpCode(200)
  rotateQr(@CurrentAuth() auth: AuthContext, @Param('id') id: string): Promise<QrRotateResult> {
    return this.chairs.rotateQrToken(auth.userId, id);
  }

  @RequirePermission('chairs.retire')
  @Post(':id/retire')
  @HttpCode(200)
  retire(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(retireWheelchairSchema)) body: z.output<typeof retireWheelchairSchema>,
  ): Promise<Wheelchair> {
    return this.chairs.retire(auth.userId, id, body.reason);
  }
}

@Controller()
export class InventoryController {
  constructor(private readonly chairs: WheelchairsService) {}

  /** Models, sizes, accessories, departments and locations for filters and forms. */
  // Models, sizes, places – no patient data; the reports' department choice needs them ("הנהלה בכירה" too).
  @AllowSeniorManagement()
  @Get('catalogs')
  catalogs(): Promise<Catalogs> {
    return this.chairs.catalogs();
  }

  @Get('dashboard')
  dashboard(@CurrentAuth() auth: AuthContext): Promise<DashboardSummary> {
    return this.chairs.dashboard(auth);
  }
}
