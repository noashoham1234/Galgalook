import { Body, Controller, Get, Param, Patch, Post, Put } from '@nestjs/common';
import {
  createAccessorySchema,
  updateAccessorySchema,
  updateInstitutionSchema,
  type AccessoryRow,
  type AccessibilityStatementInfo,
  type InstitutionSettings,
} from '@galgalook/shared';
import type { z } from 'zod';
import { AllowSeniorManagement, CurrentAuth, Public, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { SettingsService } from './settings.service.ts';

/** "הגדרות מוסד": every logged-in user reads them (name labels); only the physio manager changes them. */
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  // The institution's name and logo (the report header) – "הנהלה בכירה" too.
  @AllowSeniorManagement()
  @Get('institution')
  institution(): Promise<InstitutionSettings> {
    return this.settings.institution();
  }

  /** "הצהרת נגישות" (6c): public – the statement must be readable without logging in. Name + coordinator only. */
  @Public()
  @Get('accessibility')
  accessibility(): Promise<AccessibilityStatementInfo> {
    return this.settings.accessibilityStatement();
  }

  @RequirePermission('settings.edit')
  @Put('institution')
  updateInstitution(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(updateInstitutionSchema)) body: z.output<typeof updateInstitutionSchema>,
  ): Promise<InstitutionSettings> {
    return this.settings.updateInstitution(auth.userId, body);
  }
}

/** The accessories catalog ("ציוד נלווה"): everyone sees it; the physio manager manages it. */
@Controller('accessories')
export class AccessoriesController {
  constructor(private readonly settings: SettingsService) {}

  // The list behind "ציוד נלווה" (2026-12-17: not for "מנהל/ת מוסד").
  @RequirePermission('accessories.view')
  @Get()
  list(): Promise<AccessoryRow[]> {
    return this.settings.accessories();
  }

  @RequirePermission('accessories.manage')
  @Post()
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createAccessorySchema)) body: z.output<typeof createAccessorySchema>,
  ): Promise<AccessoryRow[]> {
    return this.settings.createAccessory(auth.userId, body.name);
  }

  @RequirePermission('accessories.manage')
  @Patch(':id')
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAccessorySchema)) body: z.output<typeof updateAccessorySchema>,
  ): Promise<AccessoryRow[]> {
    return this.settings.updateAccessory(auth.userId, id, body);
  }
}
