import { Controller, Get } from '@nestjs/common';
import type { ManagementDashboard } from '@galgalook/shared';
import { AllowSeniorManagement, CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { buildManagementDashboard } from './management-dashboard.ts';

/** The dashboard of "מנהל/ת מוסד" and "הנהלה בכירה" – counts only (2026-12-17). */
@AllowSeniorManagement()
@RequirePermission('dashboard.management')
@Controller('dashboard/management')
export class ManagementController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  dashboard(@CurrentAuth() auth: AuthContext): Promise<ManagementDashboard> {
    return buildManagementDashboard(this.prisma, auth.role === 'management');
  }
}
