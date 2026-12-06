import { Body, Controller, Post } from '@nestjs/common';
import { importChairsSchema, type ChairImportResult } from '@galgalook/shared';
import type { z } from 'zod';
import { CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { ChairImportsService } from './chair-imports.service.ts';

/** "ייבוא כיסאות מקובץ" (5e): like receiving – physio manager and management (orders.manage). */
@RequirePermission('orders.manage')
@Controller('wheelchair-imports')
export class ChairImportsController {
  constructor(private readonly imports: ChairImportsService) {}

  @Post()
  import(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(importChairsSchema)) body: z.output<typeof importChairsSchema>): Promise<ChairImportResult> {
    return this.imports.import(auth, body);
  }
}
