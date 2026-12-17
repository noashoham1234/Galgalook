import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { FORGOT_PASSWORD_DONE, forgotPasswordSchema, type NotificationsResponse } from '@galgalook/shared';
import type { Request } from 'express';
import type { z } from 'zod';
import { AllowSeniorManagement, CurrentAuth, Public, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { NotificationsService } from './notifications.service.ts';

/** The bell: every logged-in user sees only their own notifications. */
@AllowSeniorManagement()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext): Promise<NotificationsResponse> {
    return this.notifications.list(auth.userId);
  }

  @Post('read-all')
  @HttpCode(200)
  readAll(@CurrentAuth() auth: AuthContext): Promise<NotificationsResponse> {
    return this.notifications.markAllRead(auth.userId);
  }

  @Post(':id/read')
  @HttpCode(200)
  read(@CurrentAuth() auth: AuthContext, @Param('id') id: string): Promise<NotificationsResponse> {
    return this.notifications.markRead(auth.userId, id);
  }
}

/** "שכחתי סיסמה" – open without a login; always the same answer. */
@Controller('auth')
export class ForgotPasswordController {
  constructor(private readonly notifications: NotificationsService) {}

  @Public()
  @Post('forgot-password')
  @HttpCode(200)
  async forgotPassword(
    @Req() req: Request,
    @Body(new ZodValidationPipe(forgotPasswordSchema)) body: z.output<typeof forgotPasswordSchema>,
  ): Promise<{ message: string }> {
    await this.notifications.requestPasswordReset(body.fullName, req.ip ?? 'unknown');
    return { message: FORGOT_PASSWORD_DONE };
  }
}
