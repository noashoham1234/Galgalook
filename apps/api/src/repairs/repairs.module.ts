import { Module } from '@nestjs/common';
import { RepairsController } from './repairs.controller.ts';
import { RepairsService } from './repairs.service.ts';

@Module({
  controllers: [RepairsController],
  providers: [RepairsService],
})
export class RepairsModule {}
