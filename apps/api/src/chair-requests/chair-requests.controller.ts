import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  changeRequestStatusSchema,
  createChairRequestSchema,
  type ChairRequestView,
  type PatientActiveRequest,
  type WaitingChairRequest,
} from '@galgalook/shared';
import type { z } from 'zod';
import { CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { queryList } from '../common/query-list.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { ChairRequestsService } from './chair-requests.service.ts';

/**
 * Chair requests (waiting list). Viewing needs a login and is filtered by role in
 * the service (a physiotherapist sees only their own). Creating and cancelling
 * need requests.create; a status change is checked in the service: requests.manage
 * (the physio manager) for any change, or the requester cancelling their own.
 */
@Controller()
export class ChairRequestsController {
  constructor(private readonly requests: ChairRequestsService) {}

  @Get('chair-requests')
  list(
    @CurrentAuth() auth: AuthContext,
    @Query('status') status?: string,
    @Query('patientId') patientId?: string,
    @Query('department') department?: string | string[],
  ): Promise<ChairRequestView[]> {
    return this.requests.list(auth, { status: status === 'all' ? 'all' : 'active', patientId, departmentIds: queryList(department) });
  }

  /** For "הוספת כיסאות": the waiting requests a new chair may answer. */
  @RequirePermission('chairs.add')
  @Get('chair-requests/waiting')
  waiting(): Promise<WaitingChairRequest[]> {
    return this.requests.waiting();
  }

  @RequirePermission('requests.create')
  @Post('chair-requests')
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createChairRequestSchema)) body: z.output<typeof createChairRequestSchema>,
  ): Promise<ChairRequestView> {
    return this.requests.create(auth, body);
  }

  @Post('chair-requests/:id/status')
  @HttpCode(200)
  changeStatus(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(changeRequestStatusSchema)) body: z.output<typeof changeRequestStatusSchema>,
  ): Promise<ChairRequestView> {
    return this.requests.changeStatus(auth, id, body.status);
  }

  /** The patient's active request (model + size) for the chair picker – for whoever assigns chairs. */
  @RequirePermission('assignments.manage')
  @Get('patients/:id/active-request')
  activeForPatient(@Param('id') id: string): Promise<PatientActiveRequest | null> {
    return this.requests.activeForPatient(id);
  }
}
