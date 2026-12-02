import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { assignChairSchema, chainChairSchema, returnChairSchema, type AssignmentResult, type ChainResult } from '@galgalook/shared';
import type { z } from 'zod';
import { CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { AssignmentsService } from './assignments.service.ts';

/** Assign, chains and returns (physiotherapist + physio manager; management only views). */
@RequirePermission('assignments.manage')
@Controller()
export class AssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  /** "שיוך": an available chair to a patient without a chair (from the chair page). */
  @Post('assignments')
  @HttpCode(200)
  assign(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(assignChairSchema)) body: z.output<typeof assignChairSchema>,
  ): Promise<AssignmentResult> {
    return this.assignments.assign(auth.userId, body);
  }

  /**
   * The transfer chain (2026-12-02): assign / replace / take a chair from another patient,
   * and on down the chain – saved together. Replaces "replace-chair" and "transfer".
   */
  @Post('assignments/chain')
  @HttpCode(200)
  chain(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(chainChairSchema)) body: z.output<typeof chainChairSchema>,
  ): Promise<ChainResult> {
    return this.assignments.chain(auth.userId, body);
  }

  /** "לא צריך/ה כיסא": removes the "ממתין/ה לכיסא" tag. */
  @Post('patients/:id/waiting/clear')
  @HttpCode(200)
  clearWaiting(@CurrentAuth() auth: AuthContext, @Param('id') id: string): Promise<{ ok: true }> {
    return this.assignments.clearWaiting(auth.userId, id);
  }

  /** "החזרה למחסן": storage room + "הכיסא תקין" / "צריך תיקון". */
  @Post('wheelchairs/:id/return')
  @HttpCode(200)
  returnChair(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(returnChairSchema)) body: z.output<typeof returnChairSchema>,
  ): Promise<AssignmentResult> {
    return this.assignments.returnChair(auth.userId, id, body);
  }
}
