import { BadRequestException } from '@nestjs/common';
import { RECEIPT_FILE_LIMITS, RECEIPT_SCAN_MESSAGES, type ReceiptFileType } from '@galgalook/shared';
import type { Prisma } from '../generated/prisma/client.ts';

/** A receipt file after its checks (decorator-free; used by the scan, orders and receipts services). */
export interface ReceiptFile {
  mimeType: ReceiptFileType;
  bytes: Buffer;
  /** The base64 part, as sent (for the reading service). */
  base64: string;
}

const SIGNATURES: Record<ReceiptFileType, (b: Buffer) => boolean> = {
  'image/jpeg': (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'application/pdf': (b) => b.length > 5 && b.subarray(0, 5).toString('latin1') === '%PDF-',
};

const fileError = (message: string) => new BadRequestException({ statusCode: 400, message, errors: [{ path: 'file', message }] });

/**
 * "data:<type>;base64,…" → checked bytes: the declared type must be one of JPEG / PNG / PDF AND the
 * bytes must really start like that type (a renamed file is refused); size limits per type.
 */
export function decodeReceiptFile(dataUrl: string): ReceiptFile {
  const m = /^data:(image\/jpeg|image\/png|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!m) throw fileError(RECEIPT_SCAN_MESSAGES.badFile);
  const mimeType = m[1] as ReceiptFileType;
  const bytes = Buffer.from(m[2]!, 'base64');
  if (!SIGNATURES[mimeType](bytes)) throw fileError(RECEIPT_SCAN_MESSAGES.badFile);
  if (mimeType === 'application/pdf' ? bytes.length > RECEIPT_FILE_LIMITS.pdfBytes : bytes.length > RECEIPT_FILE_LIMITS.imageBytes) {
    throw fileError(mimeType === 'application/pdf' ? RECEIPT_SCAN_MESSAGES.pdfTooBig : RECEIPT_SCAN_MESSAGES.imageTooBig);
  }
  return { mimeType, bytes, base64: m[2]! };
}

/** Keeps a checked receipt file with an order or a receiving (inside the caller's transaction). */
export async function storeReceiptFile(
  tx: Prisma.TransactionClient,
  owner: { orderId: string } | { receiptId: string },
  file: ReceiptFile,
  actorId: string,
) {
  // A fresh Uint8Array (not a pooled Buffer slice) so exactly these bytes are written.
  return tx.purchaseDocument.create({
    data: { ...owner, mimeType: file.mimeType, data: new Uint8Array(file.bytes), byteSize: file.bytes.length, createdById: actorId },
    select: { id: true },
  });
}
