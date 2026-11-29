import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { assignChairSchema, replaceChairSchema, returnChairSchema, transferChairSchema, type AssignmentResult, type TransferResult } from '@galgalook/shared';
import type { z } from 'zod';
import { CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { AssignmentsService } from './assignments.service.ts';

/** Assign, return and replace chairs (physiotherapist + physio manager; management only views). */
@RequirePermission('assignments.manage')
@Controller()
export class AssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  /** "שיוך": an available chair to a patient without a chair. */
  @Post('assignments')
  @HttpCode(200)
  assign(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(assignChairSchema)) body: z.output<typeof assignChairSchema>,
  ): Promise<AssignmentResult> {
    return this.assignments.assign(auth.userId, body);
  }

  /** "העברת כיסא" (assignment board): an assigned chair from its patient to another one. */
  @Post('assignments/transfer')
  @HttpCode(200)
  transfer(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(transferChairSchema)) body: z.output<typeof transferChairSchema>,
  ): Promise<TransferResult> {
    return this.assignments.transfer(auth.userId, body);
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

  /** "החלפת כיסא": the old chair back to storage + a new chair, in one step. */
  @Post('patients/:id/replace-chair')
  @HttpCode(200)
  replace(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(replaceChairSchema)) body: z.output<typeof replaceChairSchema>,
  ): Promise<AssignmentResult> {
    return this.assignments.replace(auth.userId, id, body);
  }
}
