import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { openRepairSchema, type CloseRepairResult, type OpenRepairItem } from '@galgalook/shared';
import type { z } from 'zod';
import { CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { RepairsService } from './repairs.service.ts';

/** Viewing needs a login; opening / closing a repair needs chairs.edit (physiotherapist + physio manager). */
@Controller()
export class RepairsController {
  constructor(private readonly repairs: RepairsService) {}

  // "תחזוקה" (2026-12-17: not for "מנהל/ת מוסד").
  @RequirePermission('maintenance.view')
  @Get('repairs')
  listOpen(): Promise<OpenRepairItem[]> {
    return this.repairs.listOpen();
  }

  /** "שליחה לתיקון" (an optional note; the web opens the maintenance form). */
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

  /** "חזר מתיקון" */
  /** "ביטול" in the message right after "שליחה לתיקון" (2026-12-06). */
  @RequirePermission('chairs.edit')
  @Post('wheelchairs/:id/repairs/:repairId/undo')
  @HttpCode(200)
  undo(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Param('repairId') repairId: string): Promise<{ repairId: string }> {
    return this.repairs.undo(auth.userId, id, repairId);
  }

  @RequirePermission('chairs.edit')
  @Post('wheelchairs/:id/repairs/close')
  @HttpCode(200)
  close(@CurrentAuth() auth: AuthContext, @Param('id') id: string): Promise<CloseRepairResult> {
    return this.repairs.close(auth.userId, id);
  }
}
