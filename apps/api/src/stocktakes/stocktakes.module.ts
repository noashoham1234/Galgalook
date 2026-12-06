import { Module } from '@nestjs/common';
import { StocktakesController } from './stocktakes.controller.ts';
import { StocktakesService } from './stocktakes.service.ts';

@Module({
  controllers: [StocktakesController],
  providers: [StocktakesService],
})
export class StocktakesModule {}
