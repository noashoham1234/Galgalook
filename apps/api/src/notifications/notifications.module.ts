import { Module } from '@nestjs/common';
import { ForgotPasswordController, NotificationsController } from './notifications.controller.ts';
import { NotificationsService } from './notifications.service.ts';

@Module({
  controllers: [NotificationsController, ForgotPasswordController],
  providers: [NotificationsService],
})
export class NotificationsModule {}
