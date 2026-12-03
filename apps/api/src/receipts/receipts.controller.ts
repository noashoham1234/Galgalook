import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { receiveFromOrderSchema, receiveWithoutOrderSchema, type ReceiptView } from '@galgalook/shared';
import { CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { ReceiptsService } from './receipts.service.ts';

/** "קליטה" (Phase 5b): receiving chairs – physio manager and management (orders.manage). */
@RequirePermission('orders.manage')
@Controller('receipts')
export class ReceiptsController {
  constructor(private readonly receipts: ReceiptsService) {}

  @Get()
  list(): Promise<ReceiptView[]> {
    return this.receipts.list();
  }

  @Get(':id')
  get(@Param('id') id: string): Promise<ReceiptView> {
    return this.receipts.get(id);
  }

  /** From an order (`source: 'order'`) or without one (תרומה / אחר) – each with its own form rules (clear field errors). */
  @Post()
  receive(@CurrentAuth() auth: AuthContext, @Body() raw: unknown): Promise<ReceiptView> {
    const fromOrder = typeof raw === 'object' && raw !== null && (raw as { source?: unknown }).source === 'order';
    const body = fromOrder ? new ZodValidationPipe(receiveFromOrderSchema).transform(raw) : new ZodValidationPipe(receiveWithoutOrderSchema).transform(raw);
    return this.receipts.receive(auth, body);
  }
}
