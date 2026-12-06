import { BadGatewayException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { cleanSuggestion, formatSeatSize, RECEIPT_SCAN_MESSAGES, type PurchaseDocumentFile, type ReceiptFileType, type ReceiptSuggestion } from '@galgalook/shared';
import { isUuid } from '../orders/order-records.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { decodeReceiptFile } from './document-files.ts';
import { ReceiptReadError, type ReceiptReader } from './receipt-reader.ts';

/** DI token: the configured reader, or null when receipt reading is off. */
export const RECEIPT_READER = Symbol('RECEIPT_READER');

/**
 * "צילום קבלה" (Phase 5c): reads a receipt and returns a SUGGESTION – nothing is written. The file is
 * kept only when the order / receiving is saved with it (orders / receipts services).
 */
@Injectable()
export class ReceiptScanService {
  private readonly logger = new Logger('ReceiptScan');

  constructor(
    private readonly prisma: PrismaService,
    @Inject(RECEIPT_READER) private readonly reader: ReceiptReader | null,
  ) {}

  async scan(dataUrl: string): Promise<ReceiptSuggestion> {
    if (!this.reader) throw new ServiceUnavailableException(RECEIPT_SCAN_MESSAGES.off);
    const file = decodeReceiptFile(dataUrl);
    const [models, sizes, suppliers] = await Promise.all([
      this.prisma.wheelchairModel.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' }, select: { id: true, name: true } }),
      this.prisma.seatSize.findMany({ where: { active: true } }),
      this.prisma.supplier.findMany({ where: { active: true }, select: { id: true, name: true } }),
    ]);
    const catalog = { models, seatSizes: sizes.map((s) => ({ id: s.id, label: formatSeatSize(s) })), suppliers };
    let raw: ReceiptSuggestion;
    try {
      raw = await this.reader.read(file, catalog);
    } catch (error) {
      // Never log the file or the answer – only why it failed.
      this.logger.warn(`receipt reading failed: ${error instanceof ReceiptReadError ? `${error.reason} – ${error.message}` : String(error)}`);
      throw new BadGatewayException(RECEIPT_SCAN_MESSAGES.failed);
    }
    const suggestion = cleanSuggestion(raw, {
      modelIds: new Set(models.map((m) => m.id)),
      seatSizeIds: new Set(sizes.map((s) => s.id)),
      supplierIds: new Set(suppliers.map((s) => s.id)),
    });
    // The printed name may still match a supplier the reader did not pick (same name, other spacing / case).
    if (!suggestion.supplierId && suggestion.supplierName) {
      const wanted = suggestion.supplierName.trim().toLowerCase();
      suggestion.supplierId = suppliers.find((s) => s.name.trim().toLowerCase() === wanted)?.id ?? null;
    }
    return suggestion;
  }

  /** A kept receipt file (orders.manage). */
  async document(id: string): Promise<PurchaseDocumentFile> {
    const doc = isUuid(id) ? await this.prisma.purchaseDocument.findUnique({ where: { id } }) : null;
    if (!doc) throw new NotFoundException('הקובץ לא נמצא.');
    return { id: doc.id, mimeType: doc.mimeType as ReceiptFileType, dataUrl: `data:${doc.mimeType};base64,${Buffer.from(doc.data).toString('base64')}` };
  }
}
