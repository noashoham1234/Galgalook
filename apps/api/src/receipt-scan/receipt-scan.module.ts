import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/env.ts';
import { ReceiptScanController } from './receipt-scan.controller.ts';
import { ClaudeReceiptReader, FakeReceiptReader, type ReceiptReader } from './receipt-reader.ts';
import { RECEIPT_READER, ReceiptScanService } from './receipt-scan.service.ts';

@Module({
  controllers: [ReceiptScanController],
  providers: [
    ReceiptScanService,
    {
      provide: RECEIPT_READER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): ReceiptReader | null =>
        config.receiptReader?.kind === 'claude'
          ? new ClaudeReceiptReader(config.receiptReader.apiKey)
          : config.receiptReader?.kind === 'fake'
            ? new FakeReceiptReader()
            : null,
    },
  ],
})
export class ReceiptScanModule {}
