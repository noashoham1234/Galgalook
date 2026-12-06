import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  cancelOrderSchema,
  orderFormSchema,
  supplierFormSchema,
  updateSupplierSchema,
  type LastPrice,
  type OrderSaveResult,
  type OrderView,
  type SupplierView,
} from '@galgalook/shared';
import type { z } from 'zod';
import { CurrentAuth, RequirePermission, type AuthContext } from '../auth/decorators.ts';
import { ZodValidationPipe } from '../common/zod-validation.pipe.ts';
import { OrdersService } from './orders.service.ts';

/**
 * "ספירת מלאי והזמנות" (Phase 5a): suppliers and orders – physio manager and management only
 * (orders.manage), viewing too. Prices are left out of the answers for anyone without orders.prices.
 */
@RequirePermission('orders.manage')
@Controller()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get('suppliers')
  suppliers(): Promise<SupplierView[]> {
    return this.orders.suppliers();
  }

  @Post('suppliers')
  createSupplier(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(supplierFormSchema)) body: z.output<typeof supplierFormSchema>,
  ): Promise<SupplierView[]> {
    return this.orders.createSupplier(auth.userId, body);
  }

  @Patch('suppliers/:id')
  updateSupplier(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateSupplierSchema)) body: z.output<typeof updateSupplierSchema>,
  ): Promise<SupplierView[]> {
    return this.orders.updateSupplier(auth.userId, id, body);
  }

  @Get('orders')
  list(@CurrentAuth() auth: AuthContext, @Query('status') status?: string): Promise<OrderView[]> {
    return this.orders.list(auth, { status: status === 'active' ? 'active' : 'all' });
  }

  /** For filling a new line's price (orders.prices only – the route overrides the class permission). */
  @RequirePermission('orders.prices')
  @Get('orders/last-prices')
  lastPrices(@Query('supplierId') supplierId?: string): Promise<LastPrice[]> {
    return this.orders.lastPrices(supplierId ?? '');
  }

  @Get('orders/:id')
  get(@CurrentAuth() auth: AuthContext, @Param('id') id: string): Promise<OrderView> {
    return this.orders.get(auth, id);
  }

  @Post('orders')
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(orderFormSchema)) body: z.output<typeof orderFormSchema>,
  ): Promise<OrderSaveResult> {
    return this.orders.create(auth, body);
  }

  @Put('orders/:id')
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(orderFormSchema)) body: z.output<typeof orderFormSchema>,
  ): Promise<OrderSaveResult> {
    return this.orders.update(auth, id, body);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(cancelOrderSchema)) body: z.output<typeof cancelOrderSchema>,
  ): Promise<OrderView> {
    return this.orders.cancel(auth, id, body);
  }
}
