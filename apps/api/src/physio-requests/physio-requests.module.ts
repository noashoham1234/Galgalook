import { Module } from '@nestjs/common';
import { PhysioRequestsController } from './physio-requests.controller.ts';
import { PhysioRequestsService } from './physio-requests.service.ts';

@Module({
  controllers: [PhysioRequestsController],
  providers: [PhysioRequestsService],
})
export class PhysioRequestsModule {}
