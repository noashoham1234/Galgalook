import { Module } from '@nestjs/common';
import { ChairImportsController } from './chair-imports.controller.ts';
import { ChairImportsService } from './chair-imports.service.ts';

@Module({
  controllers: [ChairImportsController],
  providers: [ChairImportsService],
})
export class ChairImportsModule {}
