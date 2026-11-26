import { Module } from '@nestjs/common';
import { AccessoriesController, SettingsController } from './settings.controller.ts';
import { SettingsService } from './settings.service.ts';

@Module({
  controllers: [SettingsController, AccessoriesController],
  providers: [SettingsService],
})
export class SettingsModule {}
