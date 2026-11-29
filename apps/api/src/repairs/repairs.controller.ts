import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { closeRepairSchema, openRepairSchema, type OpenRepairItem, type RepairPhotoData } from '@galgalook/shared';
import type { z } from 'zod';
import { CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { RepairsService } from './repairs.service.ts';

/** Viewing needs a login; opening / closing a repair needs chairs.edit (physiotherapist + physio manager). */
@Controller()
export class RepairsController {
  constructor(private readonly repairs: RepairsService) {}

  @Get('repairs')
  listOpen(): Promise<OpenRepairItem[]> {
    return this.repairs.listOpen();
  }

  @Get('repair-photos/:id')
  photo(@Param('id') id: string): Promise<RepairPhotoData> {
    return this.repairs.photo(id);
  }

  /** "העברה לתיקון" */
  @RequirePermission('chairs.edit')
  @Post('wheelchairs/:id/repairs')
  @HttpCode(200)
  open(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(openRepairSchema)) body: z.output<typeof openRepairSchema>,
  ): Promise<{ repairId: string }> {
    return this.repairs.open(auth.userId, id, body);
  }

  /** "סיום תיקון – הכיסא תקין" */
  @RequirePermission('chairs.edit')
  @Post('wheelchairs/:id/repairs/close')
  @HttpCode(200)
  close(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(closeRepairSchema)) body: z.output<typeof closeRepairSchema>,
  ): Promise<{ repairId: string }> {
    return this.repairs.close(auth.userId, id, body);
  }
}
