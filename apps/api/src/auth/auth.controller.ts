import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Post, Put, Req, Res } from '@nestjs/common';
import {
  changePasswordSchema,
  CLIENT_HEADER,
  loginSchema,
  myDepartmentsSchema,
  type AuthSettings,
  type AuthTokenResponse,
  type AuthUser,
  type ClientKind,
} from '@galgalook/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { parseCookies } from '../common/cookies.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { APP_CONFIG, type AppConfig } from '../config/env.ts';
import { AuthService, type IssuedTokens } from './auth.service.ts';
import { AllowPendingPasswordChange, AllowSeniorManagement, CurrentAuth, Public, type AuthContext } from './decorators.ts';

/** Name and path of the httpOnly refresh cookie used by browsers. */
export const REFRESH_COOKIE = 'galgalook_rt';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

/**
 * Every client must say what it is. Browsers cannot add this header to a
 * cross-site form post, so it also protects the cookie endpoints against CSRF.
 */
function clientKind(req: Request): ClientKind {
  const value = req.headers[CLIENT_HEADER];
  if (value === 'web' || value === 'native') return value;
  throw new BadRequestException('בקשה לא תקינה');
}

// The own account – every role, "הנהלה בכירה" too.
@AllowSeniorManagement()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: z.output<typeof loginSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthTokenResponse> {
    const client = clientKind(req);
    const issued = await this.auth.login(body.fullName, body.password, { ip: req.ip ?? 'unknown', client }, body.rememberMe);
    return this.respond(issued, client, res);
  }

  /** Session lengths from the server settings, shown on the login screen. */
  @Public()
  @Get('settings')
  settings(): AuthSettings {
    return {
      sessionHours: this.config.sessionHours,
      rememberMeDays: this.config.rememberMeDays,
      demoMode: this.config.demoMode,
      publicAppUrl: this.config.publicAppUrl,
      receiptReading: this.config.receiptReader !== null,
    };
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<AuthTokenResponse> {
    const client = clientKind(req);
    try {
      const issued = await this.auth.refresh(this.refreshTokenFrom(req, client));
      return this.respond(issued, client, res);
    } catch (error) {
      this.clearCookie(res);
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const client = clientKind(req);
    await this.auth.logout(this.refreshTokenFrom(req, client));
    this.clearCookie(res);
  }

  /** "יציאה מכל המכשירים" – this device and every other one. */
  @AllowPendingPasswordChange()
  @Post('logout-all')
  @HttpCode(204)
  async logoutAll(@CurrentAuth() auth: AuthContext, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logoutAll(auth.userId);
    this.clearCookie(res);
  }

  @AllowPendingPasswordChange()
  @Get('me')
  me(@CurrentAuth() auth: AuthContext): Promise<AuthUser> {
    return this.auth.me(auth.userId);
  }

  /** Stars: the user's own "המחלקות שלי" (any logged-in user; a display preference). */
  @Put('me/departments')
  setMyDepartments(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(myDepartmentsSchema)) body: z.output<typeof myDepartmentsSchema>,
  ): Promise<AuthUser> {
    return this.auth.setMyDepartments(auth.userId, body.departmentIds);
  }

  @AllowPendingPasswordChange()
  @Post('change-password')
  @HttpCode(200)
  changePassword(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: z.output<typeof changePasswordSchema>,
  ): Promise<AuthUser> {
    return this.auth.changePassword(auth.userId, auth.sessionId, body.currentPassword, body.newPassword);
  }

  private refreshTokenFrom(req: Request, client: ClientKind): string | undefined {
    if (client === 'native') {
      const token = (req.body as { refreshToken?: unknown } | undefined)?.refreshToken;
      return typeof token === 'string' ? token : undefined;
    }
    return parseCookies(req.headers.cookie)[REFRESH_COOKIE];
  }

  /** Browsers get the refresh token only as an httpOnly cookie; native apps get it in the body. */
  private respond(issued: IssuedTokens, client: ClientKind, res: Response): AuthTokenResponse {
    const body: AuthTokenResponse = { accessToken: issued.accessToken, expiresIn: issued.expiresIn, user: issued.user };
    if (client === 'native') return { ...body, refreshToken: issued.refreshToken };
    res.cookie(REFRESH_COOKIE, issued.refreshToken, {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: 'strict',
      path: REFRESH_COOKIE_PATH,
      expires: issued.sessionExpiresAt,
    });
    return body;
  }

  private clearCookie(res: Response) {
    res.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure: this.config.cookieSecure, sameSite: 'strict', path: REFRESH_COOKIE_PATH });
  }
}
