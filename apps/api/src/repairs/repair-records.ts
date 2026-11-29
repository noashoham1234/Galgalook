import { BadRequestException } from '@nestjs/common';
import { parseImageDataUrl, REPAIR_MESSAGES, type RepairPhotoStage } from '@galgalook/shared';
import type { Prisma } from '../generated/prisma/client.ts';

/**
 * Repair records inside a transaction (decorator-free, shared by the repairs and
 * the assignments services). The chair row must already be locked by the caller.
 * Rule kept here: condition "in_repair" ⇔ exactly one open repair.
 */

type Tx = Prisma.TransactionClient;

/** The photo really is a JPEG / PNG (file signature, not only the declared type). */
export function decodeRepairPhoto(dataUrl: string, index: number): { bytes: Uint8Array<ArrayBuffer>; mime: string } {
  const parsed = parseImageDataUrl(dataUrl);
  const bytes = parsed ? new Uint8Array(Buffer.from(parsed.base64, 'base64')) : new Uint8Array();
  const png = bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const jpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!parsed || (parsed.mime === 'image/png' ? !png : !jpeg)) {
    const path = `photos.${index}`;
    throw new BadRequestException({ statusCode: 400, message: REPAIR_MESSAGES.badPhoto, errors: [{ path, message: REPAIR_MESSAGES.badPhoto }] });
  }
  return { bytes, mime: parsed.mime };
}

/** Checks every photo first (nothing is written when one is bad). */
export function decodeRepairPhotos(photos: string[]) {
  return photos.map(decodeRepairPhoto);
}

async function savePhotos(tx: Tx, repairId: string, stage: RepairPhotoStage, photos: ReturnType<typeof decodeRepairPhotos>, actorId: string | null) {
  for (const p of photos) {
    await tx.repairPhoto.create({ data: { repairId, stage, mimeType: p.mime, data: p.bytes, byteSize: p.bytes.length, uploadedById: actorId } });
  }
}

export async function findOpenRepair(tx: Tx, wheelchairId: string) {
  return tx.repair.findFirst({ where: { wheelchairId, closedAt: null } });
}

/** Opens a repair and sets the chair "in repair" (an assignment, if any, stays). */
export async function openRepairRecord(
  tx: Tx,
  input: { wheelchairId: string; actorId: string | null; note: string | null; photos?: ReturnType<typeof decodeRepairPhotos>; at: Date },
) {
  const repair = await tx.repair.create({
    data: { wheelchairId: input.wheelchairId, openedAt: input.at, openedById: input.actorId, faultNote: input.note },
  });
  await tx.wheelchair.update({ where: { id: input.wheelchairId }, data: { condition: 'in_repair' } });
  await savePhotos(tx, repair.id, 'opened', input.photos ?? [], input.actorId);
  return repair;
}

/** Closes the open repair and sets the chair "ready". */
export async function closeRepairRecord(
  tx: Tx,
  input: { repairId: string; wheelchairId: string; actorId: string | null; note: string | null; photos?: ReturnType<typeof decodeRepairPhotos>; at: Date },
) {
  await tx.repair.update({ where: { id: input.repairId }, data: { closedAt: input.at, closedById: input.actorId, fixNote: input.note } });
  await tx.wheelchair.update({ where: { id: input.wheelchairId }, data: { condition: 'ready' } });
  await savePhotos(tx, input.repairId, 'closed', input.photos ?? [], input.actorId);
}

/**
 * A chair came back to storage (return / replacement / move) with the answer
 * "הכיסא תקין" or "צריך תיקון": keeps the repair records in step with it.
 * - needs repair and no open repair → open one (the note = what needs fixing);
 * - fine while a repair was open (an assigned chair in repair) → close it.
 */
export async function syncRepairWithCondition(
  tx: Tx,
  input: { wheelchairId: string; condition: 'ready' | 'in_repair'; actorId: string; note: string | null; at: Date },
) {
  const open = await findOpenRepair(tx, input.wheelchairId);
  if (input.condition === 'in_repair' && !open) {
    await openRepairRecord(tx, { wheelchairId: input.wheelchairId, actorId: input.actorId, note: input.note, at: input.at });
  } else if (input.condition === 'ready' && open) {
    await closeRepairRecord(tx, { repairId: open.id, wheelchairId: input.wheelchairId, actorId: input.actorId, note: input.note, at: input.at });
  }
}
