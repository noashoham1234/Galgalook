import { Body, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  createUserSchema,
  resetPasswordRequestSchema,
  updateUserSchema,
  USER_ROLES,
  type ManagedUser,
  type TemporaryPasswordResponse,
  type UserAuditPage,
  type UserRole,
} from '@galgalook/shared';
import type { z } from 'zod';
import { CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { USER_MESSAGES, UsersService, type UserListQuery } from './users.service.ts';

/** A malformed id in the URL is simply "not found". */
const uuid = new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException(USER_MESSAGES.notFound) });

/**
 * User management – physio manager and management only (server-enforced).
 * Users are never deleted, only deactivated. Every change is in the audit log.
 */
@RequirePermission('users.manage')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@Query('q') q?: string, @Query('role') role?: string, @Query('status') status?: string): Promise<ManagedUser[]> {
    const query: UserListQuery = {
      q,
      role: (USER_ROLES as readonly string[]).includes(role ?? '') ? (role as UserRole) : undefined,
      status: status === 'active' || status === 'inactive' ? status : 'all',
    };
    return this.users.list(query);
  }

  /** The user-changes log ("יומן שינויים"). */
  @Get('audit')
  audit(@Query('userId') userId?: string, @Query('before') before?: string): Promise<UserAuditPage> {
    return this.users.audit({ userId: userId || undefined, before: before || undefined });
  }

  @Post()
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createUserSchema)) body: z.output<typeof createUserSchema>,
  ): Promise<TemporaryPasswordResponse> {
    return this.users.create(auth.userId, body);
  }

  @Patch(':id')
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) body: z.output<typeof updateUserSchema>,
  ): Promise<ManagedUser> {
    return this.users.update(auth.userId, id, body);
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  deactivate(@CurrentAuth() auth: AuthContext, @Param('id', uuid) id: string): Promise<ManagedUser> {
    return this.users.deactivate(auth.userId, id);
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  reactivate(@CurrentAuth() auth: AuthContext, @Param('id', uuid) id: string): Promise<ManagedUser> {
    return this.users.reactivate(auth.userId, id);
  }

  /** Only a deactivated user; the row stays (history keeps the name). */
  @Post(':id/delete')
  @HttpCode(200)
  remove(@CurrentAuth() auth: AuthContext, @Param('id', uuid) id: string): Promise<{ ok: true }> {
    return this.users.remove(auth.userId, id);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  resetPassword(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(resetPasswordRequestSchema)) body: z.output<typeof resetPasswordRequestSchema>,
  ): Promise<TemporaryPasswordResponse> {
    return this.users.resetPassword(auth.userId, id, body.requestId);
  }

  /** "ניתוק מכל המכשירים". */
  @Post(':id/revoke-sessions')
  @HttpCode(200)
  revokeSessions(@CurrentAuth() auth: AuthContext, @Param('id', uuid) id: string): Promise<{ sessionsEnded: number }> {
    return this.users.revokeSessions(auth.userId, id);
  }
}
