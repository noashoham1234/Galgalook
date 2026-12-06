import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  closeStocktakeSchema,
  countStocktakeSchema,
  openStocktakeSchema,
  uncountStocktakeSchema,
  type StocktakeCountResult,
  type StocktakeDetail,
  type StocktakeListItem,
} from '@galgalook/shared';
import type { z } from 'zod';
import { CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { StocktakesService } from './stocktakes.service.ts';

/**
 * "ספירת מלאי" (Phase 5d): viewing and counting – stocktake.count (all three roles); opening and
 * closing – stocktake.manage (physio manager, management).
 */
@RequirePermission('stocktake.count')
@Controller('stocktakes')
export class StocktakesController {
  constructor(private readonly stocktakes: StocktakesService) {}

  @Get()
  list(): Promise<StocktakeListItem[]> {
    return this.stocktakes.list();
  }

  @Get(':id')
  get(@Param('id') id: string): Promise<StocktakeDetail> {
    return this.stocktakes.get(id);
  }

  @RequirePermission('stocktake.manage')
  @Post()
  open(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(openStocktakeSchema)) body: z.output<typeof openStocktakeSchema>): Promise<StocktakeDetail> {
    return this.stocktakes.open(auth, body);
  }

  @Post(':id/count')
  @HttpCode(200)
  count(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(countStocktakeSchema)) body: z.output<typeof countStocktakeSchema>,
  ): Promise<StocktakeCountResult> {
    return this.stocktakes.count(auth, id, body);
  }

  @Post(':id/uncount')
  @HttpCode(200)
  uncount(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(uncountStocktakeSchema)) body: z.output<typeof uncountStocktakeSchema>,
  ): Promise<StocktakeCountResult> {
    return this.stocktakes.uncount(id, body.wheelchairId);
  }

  @RequirePermission('stocktake.manage')
  @Post(':id/close')
  @HttpCode(200)
  close(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(closeStocktakeSchema)) body: z.output<typeof closeStocktakeSchema>,
  ): Promise<StocktakeDetail> {
    return this.stocktakes.close(auth, id, body);
  }
}
