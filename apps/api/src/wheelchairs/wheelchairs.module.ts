import { Module } from '@nestjs/common';
import { InventoryController, WheelchairsController } from './wheelchairs.controller.ts';
import { WheelchairsService } from './wheelchairs.service.ts';

@Module({
  controllers: [WheelchairsController, InventoryController],
  providers: [WheelchairsService],
  exports: [WheelchairsService],
})
export class WheelchairsModule {}
