import { Module } from '@nestjs/common';
import { ChairRequestsController } from './chair-requests.controller.ts';
import { ChairRequestsService } from './chair-requests.service.ts';

@Module({
  controllers: [ChairRequestsController],
  providers: [ChairRequestsService],
})
export class ChairRequestsModule {}
