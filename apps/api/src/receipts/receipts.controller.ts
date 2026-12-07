import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { addChairsSchema, type ChairAdditionView } from '@galgalook/shared';
import type { z } from 'zod';
import { CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { ReceiptsService } from './receipts.service.ts';

/** "הוספת כיסאות" (2026-12-07): chairs.edit, like adding one chair. */
@RequirePermission('chairs.edit')
@Controller('wheelchair-additions')
export class ReceiptsController {
  constructor(private readonly additions: ReceiptsService) {}

  @Get(':id')
  get(@Param('id') id: string): Promise<ChairAdditionView> {
    return this.additions.get(id);
  }

  @Post()
  add(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(addChairsSchema)) body: z.output<typeof addChairsSchema>): Promise<ChairAdditionView> {
    return this.additions.add(auth, body);
  }
}
