import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { receiptScanSchema, type PurchaseDocumentFile, type ReceiptSuggestion } from '@galgalook/shared';
import type { z } from 'zod';
import { RequirePermission } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { ReceiptScanService } from './receipt-scan.service.ts';

/** "צילום קבלה" (5c): physio manager and management (orders.manage), like orders and receiving. */
@RequirePermission('orders.manage')
@Controller()
export class ReceiptScanController {
  constructor(private readonly scans: ReceiptScanService) {}

  /** Reads a receipt → a suggestion to check (nothing is saved). 503 when reading is off, 502 when it failed. */
  @Post('receipt-scans')
  @HttpCode(200)
  scan(@Body(new ZodValidationPipe(receiptScanSchema)) body: z.output<typeof receiptScanSchema>): Promise<ReceiptSuggestion> {
    return this.scans.scan(body.file);
  }

  @Get('purchase-documents/:id')
  document(@Param('id') id: string): Promise<PurchaseDocumentFile> {
    return this.scans.document(id);
  }
}
