import { ForbiddenException, Inject, Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { can, FORBIDDEN_MESSAGE, type Permission, type UserRole } from '@galgalook/shared';
import { APP_CONFIG, type AppConfig } from '../config/env.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { AUTH_MESSAGES } from './auth.service.ts';
import { ALLOW_PENDING_PASSWORD, ALLOW_SENIOR, IS_PUBLIC, REQUIRED_PERMISSION, type AuthedRequest } from './decorators.ts';
import { verifyAccessToken } from './tokens.ts';

export const PASSWORD_CHANGE_REQUIRED = 'יש להחליף את הסיסמה הזמנית לפני שממשיכים.';

/**
 * Global guard: every endpoint requires a valid access token unless marked @Public().
 * Besides the token signature it checks the session and user in the database,
 * so logout, deactivation and expiry take effect immediately.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const header = request.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    const claims = token ? await verifyAccessToken(token, this.config.jwtAccessSecret) : null;
    if (!claims) throw new UnauthorizedException(AUTH_MESSAGES.sessionEnded);

    const session = await this.prisma.session.findUnique({ where: { id: claims.sessionId }, include: { user: true } });
    const now = new Date();
    if (!session || session.userId !== claims.userId || session.revokedAt || session.expiresAt <= now || !session.user.active) {
      throw new UnauthorizedException(AUTH_MESSAGES.sessionEnded);
    }

    request.auth = {
      userId: session.userId,
      sessionId: session.id,
      role: session.user.role as UserRole,
      mustChangePassword: session.user.mustChangePassword,
    };

    if (request.auth.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD, targets)) {
      throw new ForbiddenException(PASSWORD_CHANGE_REQUIRED);
    }

    // "הנהלה בכירה": only what is marked for it (dashboard, reports, catalogs, its own account, the bell).
    if (request.auth.role === 'senior_management' && !this.reflector.getAllAndOverride<boolean>(ALLOW_SENIOR, targets)) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }

    // Role check (the role comes from the database, so a change applies at once).
    const permission = this.reflector.getAllAndOverride<Permission | undefined>(REQUIRED_PERMISSION, targets);
    if (permission && !can(request.auth.role, permission)) throw new ForbiddenException(FORBIDDEN_MESSAGE);
    return true;
  }
}
