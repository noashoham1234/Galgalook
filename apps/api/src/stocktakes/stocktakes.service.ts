import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  formatAssetCode,
  formatPatientName,
  type StocktakeChairWhereabouts,
  formatSeatSize,
  parseChairCodeQuery,
  parseChairQrText,
  STOCKTAKE_MESSAGES,
  stocktakeResult,
  type StocktakeCountResult,
  type StocktakeDetail,
  type StocktakeItemView,
  type StocktakeListItem,
  type StocktakeSummary,
} from '@galgalook/shared';
import type { z } from 'zod';
import type { closeStocktakeSchema, countStocktakeSchema, openStocktakeSchema } from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import type { AuthContext } from '../auth/decorators.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { isUuid } from '../common/uuid.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { chairInclude, chairLocation } from '../wheelchairs/wheelchair-views.ts';

type Tx = Prisma.TransactionClient;
type OpenInput = z.output<typeof openStocktakeSchema>;
type CountInput = z.output<typeof countStocktakeSchema>;
type CloseInput = z.output<typeof closeStocktakeSchema>;

const fieldError = (path: string, message: string) => new BadRequestException({ statusCode: 400, message, errors: [{ path, message }] });

const itemInclude = {
  wheelchair: { select: { id: true, assetNumber: true, model: { select: { name: true } }, seatSize: true } },
  expectedLocation: { select: { name: true } },
  foundLocation: { select: { name: true } },
  countedBy: { select: { fullName: true } },
} satisfies Prisma.StocktakeItemInclude;
type ItemRow = Prisma.StocktakeItemGetPayload<{ include: typeof itemInclude }>;

const stocktakeInclude = {
  location: { select: { id: true, name: true, type: true, color: true } },
  openedBy: { select: { fullName: true } },
  closedBy: { select: { fullName: true } },
  items: { select: { wheelchairId: true, expectedLocationId: true, foundLocationId: true } },
} satisfies Prisma.StocktakeInclude;
type StocktakeRow = Prisma.StocktakeGetPayload<{ include: typeof stocktakeInclude }>;

function summarize(items: ReadonlyArray<{ wheelchairId: string | null; expectedLocationId: string | null; foundLocationId: string | null }>): StocktakeSummary {
  const s: StocktakeSummary = { here: 0, elsewhere: 0, notCounted: 0, unknown: 0, expected: 0 };
  for (const item of items) {
    if (item.wheelchairId && item.expectedLocationId) s.expected++;
    const r = stocktakeResult(item);
    if (r === 'here') s.here++;
    else if (r === 'elsewhere') s.elsewhere++;
    else if (r === 'not_counted') s.notCounted++;
    else s.unknown++;
  }
  return s;
}

function itemView(row: ItemRow): StocktakeItemView {
  return {
    id: row.id,
    result: stocktakeResult(row),
    chair: row.wheelchair
      ? { id: row.wheelchair.id, assetCode: formatAssetCode(row.wheelchair.assetNumber), modelName: row.wheelchair.model.name, seatSizeLabel: formatSeatSize(row.wheelchair.seatSize) }
      : null,
    expectedPlace: row.expectedLocation?.name ?? null,
    foundPlace: row.foundLocation?.name ?? null,
    scannedText: row.scannedText,
    countedAt: row.countedAt?.toISOString() ?? null,
    countedBy: row.countedBy?.fullName ?? null,
  };
}

/**
 * Stocktakes (Phase 5d). Opening fixes the list of chairs expected in the place(s); counting only
 * writes stocktake rows – it never changes a chair, its place or its status.
 */
@Injectable()
export class StocktakesService {
  constructor(private readonly prisma: PrismaService) {}

  private listItem(row: StocktakeRow): StocktakeListItem {
    return {
      id: row.id,
      stocktakeNumber: row.stocktakeNumber,
      place: row.location ? { id: row.location.id, name: row.location.name, type: row.location.type, color: row.location.color } : null,
      openedAt: row.openedAt.toISOString(),
      openedBy: row.openedBy.fullName,
      closedAt: row.closedAt?.toISOString() ?? null,
      closedBy: row.closedBy?.fullName ?? null,
      note: row.note,
      closeNote: row.closeNote,
      summary: summarize(row.items),
    };
  }

  /** Open ones first (newest first), then the history (newest first). */
  async list(): Promise<StocktakeListItem[]> {
    const rows = await this.prisma.stocktake.findMany({ include: stocktakeInclude, orderBy: { stocktakeNumber: 'desc' } });
    return rows.map((r) => this.listItem(r)).sort((a, b) => Number(a.closedAt !== null) - Number(b.closedAt !== null));
  }

  /** Where the system says each chair is now, and its last move (2026-12-08). */
  private async whereabouts(ids: string[]): Promise<Map<string, StocktakeChairWhereabouts>> {
    const result = new Map<string, StocktakeChairWhereabouts>();
    if (ids.length === 0) return result;
    const [chairs, moves] = await Promise.all([
      this.prisma.wheelchair.findMany({ where: { id: { in: ids } }, include: chairInclude }),
      this.prisma.locationEvent.findMany({
        where: { wheelchairId: { in: ids } },
        orderBy: [{ at: 'desc' }, { createdAt: 'desc' }],
        distinct: ['wheelchairId'],
        select: { wheelchairId: true, at: true, reason: true, toLocation: { select: { name: true } } },
      }),
    ]);
    for (const c of chairs) {
      const holder = c.assignments.find((a) => !a.temporary) ?? c.assignments[0];
      const move = moves.find((m) => m.wheelchairId === c.id);
      result.set(c.id, {
        patient: holder ? { id: holder.patient.id, displayName: formatPatientName(holder.patient), departmentName: holder.patient.department.name } : null,
        placeName: chairLocation(c)?.name ?? null,
        lastMove: move ? { at: move.at.toISOString(), toName: move.toLocation.name, reason: move.reason } : null,
      });
    }
    return result;
  }

  async get(id: string): Promise<StocktakeDetail> {
    const row = isUuid(id) ? await this.prisma.stocktake.findUnique({ where: { id }, include: stocktakeInclude }) : null;
    if (!row) throw new NotFoundException(STOCKTAKE_MESSAGES.notFound);
    const items = await this.prisma.stocktakeItem.findMany({ where: { stocktakeId: id }, include: itemInclude });
    const order = { not_counted: 0, elsewhere: 1, unknown: 2, here: 3 } as const;
    const whereabouts = await this.whereabouts(items.flatMap((i) => (i.wheelchairId ? [i.wheelchairId] : [])));
    const views = items
      .map((i) => ({ ...itemView(i), system: i.wheelchairId ? (whereabouts.get(i.wheelchairId) ?? null) : null }))
      .sort((a, b) => order[a.result] - order[b.result] || (a.chair?.assetCode ?? '').localeCompare(b.chair?.assetCode ?? '', 'en', { numeric: true }));
    return { ...this.listItem(row), items: views };
  }

  /**
   * "ספירה חדשה": for one active place (a department's location or a storage room) or the whole
   * institution. The chairs expected there (not retired; the place derived as everywhere else) are
   * written as rows now. At most one open stocktake per place (and one for the whole institution).
   */
  async open(auth: AuthContext, input: OpenInput): Promise<StocktakeDetail> {
    const id = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('galgalook:stocktakes'))`;
      const location = input.locationId ? (isUuid(input.locationId) ? await tx.location.findUnique({ where: { id: input.locationId } }) : null) : null;
      if (input.locationId && (!location || !location.active)) throw fieldError('locationId', STOCKTAKE_MESSAGES.placeMissing);
      const open = await tx.stocktake.count({ where: { closedAt: null, locationId: location?.id ?? null } });
      if (open > 0) throw new ConflictException(STOCKTAKE_MESSAGES.alreadyOpen);
      const chairs = await tx.wheelchair.findMany({ where: { lifecycle: 'active' }, include: chairInclude });
      const expected = chairs
        .map((c) => ({ id: c.id, locationId: chairLocation(c)?.id ?? null }))
        .filter((c): c is { id: string; locationId: string } => c.locationId !== null && (!location || c.locationId === location.id));
      const created = await tx.stocktake.create({ data: { locationId: location?.id ?? null, note: input.note, openedById: auth.userId } });
      if (expected.length) {
        await tx.stocktakeItem.createMany({ data: expected.map((c) => ({ stocktakeId: created.id, wheelchairId: c.id, expectedLocationId: c.locationId })) });
      }
      await writeAudit(tx, {
        actorId: auth.userId,
        action: 'stocktake.opened',
        entityType: 'stocktake',
        entityId: created.id,
        after: { stocktakeNumber: created.stocktakeNumber, place: location?.name ?? 'כל המוסד', expected: expected.length, note: input.note },
      });
      return created.id;
    }, { timeout: 60_000, maxWait: 15_000 });
    return this.get(id);
  }

  private async lockedOpen(tx: Tx, id: string) {
    if (!isUuid(id)) throw new NotFoundException(STOCKTAKE_MESSAGES.notFound);
    await tx.$queryRaw`SELECT id FROM stocktakes WHERE id = ${id}::uuid FOR UPDATE`;
    const stocktake = await tx.stocktake.findUnique({ where: { id } });
    if (!stocktake) throw new NotFoundException(STOCKTAKE_MESSAGES.notFound);
    if (stocktake.closedAt) throw new ConflictException(STOCKTAKE_MESSAGES.closed);
    return stocktake;
  }

  /**
   * One count (a scan, a typed code or a tick), in the place counted now: the stocktake's place, or –
   * in a whole-institution stocktake – the place chosen on the screen. A chair counted again in the
   * same place = a repeat (nothing changes); in another place = the newest place wins. A barcode that
   * is not a chair's label is kept as "ברקוד לא מוכר" (once per text and place).
   */
  async count(auth: AuthContext, id: string, input: CountInput): Promise<StocktakeCountResult> {
    const result = await this.prisma.$transaction(async (tx) => {
      const stocktake = await this.lockedOpen(tx, id);
      let placeId = stocktake.locationId;
      if (!placeId) {
        const chosen = input.locationId && isUuid(input.locationId) ? await tx.location.findUnique({ where: { id: input.locationId } }) : null;
        if (!chosen || !chosen.active) throw fieldError('locationId', STOCKTAKE_MESSAGES.countPlaceMissing);
        placeId = chosen.id;
      } else if (input.locationId && input.locationId !== placeId) {
        throw fieldError('locationId', STOCKTAKE_MESSAGES.placeOutside);
      }
      const at = new Date();
      let chairId: string | null = null;
      if (input.wheelchairId) {
        chairId = isUuid(input.wheelchairId) ? ((await tx.wheelchair.findUnique({ where: { id: input.wheelchairId }, select: { id: true } }))?.id ?? null) : null;
        if (!chairId) throw new NotFoundException(STOCKTAKE_MESSAGES.codeNotFound);
      } else if (input.code) {
        const n = parseChairCodeQuery(input.code);
        chairId = n ? ((await tx.wheelchair.findUnique({ where: { assetNumber: n }, select: { id: true } }))?.id ?? null) : null;
        if (!chairId) throw fieldError('code', STOCKTAKE_MESSAGES.codeNotFound);
      } else {
        const token = parseChairQrText(input.scannedText!);
        chairId = token ? ((await tx.wheelchair.findUnique({ where: { qrToken: token }, select: { id: true } }))?.id ?? null) : null;
        if (!chairId) {
          const text = input.scannedText!.slice(0, 500);
          const seen = await tx.stocktakeItem.findFirst({ where: { stocktakeId: id, wheelchairId: null, scannedText: text, foundLocationId: placeId } });
          if (seen) return { itemId: seen.id, repeat: true };
          const row = await tx.stocktakeItem.create({
            data: { stocktakeId: id, scannedText: text, foundLocationId: placeId, countedAt: at, countedById: auth.userId },
          });
          return { itemId: row.id, repeat: false };
        }
      }
      const existing = await tx.stocktakeItem.findFirst({ where: { stocktakeId: id, wheelchairId: chairId } });
      if (existing?.foundLocationId === placeId) return { itemId: existing.id, repeat: true };
      if (existing) {
        await tx.stocktakeItem.update({ where: { id: existing.id }, data: { foundLocationId: placeId, countedAt: at, countedById: auth.userId } });
        return { itemId: existing.id, repeat: false };
      }
      const row = await tx.stocktakeItem.create({
        data: { stocktakeId: id, wheelchairId: chairId, foundLocationId: placeId, countedAt: at, countedById: auth.userId },
      });
      return { itemId: row.id, repeat: false };
    });
    const [item, all] = await Promise.all([
      this.prisma.stocktakeItem.findUniqueOrThrow({ where: { id: result.itemId }, include: itemInclude }),
      this.prisma.stocktakeItem.findMany({ where: { stocktakeId: id }, select: { wheelchairId: true, expectedLocationId: true, foundLocationId: true } }),
    ]);
    return { item: itemView(item), repeat: result.repeat, summary: summarize(all) };
  }

  /** Removes a tick from an expected chair (a mistake) – it is "לא נסרק" again. */
  async uncount(id: string, wheelchairId: string): Promise<StocktakeCountResult> {
    const itemId = await this.prisma.$transaction(async (tx) => {
      await this.lockedOpen(tx, id);
      const item = isUuid(wheelchairId) ? await tx.stocktakeItem.findFirst({ where: { stocktakeId: id, wheelchairId } }) : null;
      if (!item || !item.expectedLocationId) throw new ConflictException(STOCKTAKE_MESSAGES.notExpected);
      await tx.stocktakeItem.update({ where: { id: item.id }, data: { foundLocationId: null, countedAt: null, countedById: null } });
      return item.id;
    });
    const [item, all] = await Promise.all([
      this.prisma.stocktakeItem.findUniqueOrThrow({ where: { id: itemId }, include: itemInclude }),
      this.prisma.stocktakeItem.findMany({ where: { stocktakeId: id }, select: { wheelchairId: true, expectedLocationId: true, foundLocationId: true } }),
    ]);
    return { item: itemView(item), repeat: false, summary: summarize(all) };
  }

  /** "סגירת הספירה": the summary is kept (audited); chairs not counted stay "לא נסרק – לבדיקה" – nothing is changed. */
  async close(auth: AuthContext, id: string, input: CloseInput): Promise<StocktakeDetail> {
    await this.prisma.$transaction(async (tx) => {
      const stocktake = await this.lockedOpen(tx, id);
      const items = await tx.stocktakeItem.findMany({ where: { stocktakeId: id }, select: { wheelchairId: true, expectedLocationId: true, foundLocationId: true } });
      await tx.stocktake.update({ where: { id }, data: { closedAt: new Date(), closedById: auth.userId, closeNote: input.note } });
      await writeAudit(tx, {
        actorId: auth.userId,
        action: 'stocktake.closed',
        entityType: 'stocktake',
        entityId: id,
        before: { stocktakeNumber: stocktake.stocktakeNumber },
        after: { ...summarize(items), note: input.note },
      });
    });
    return this.get(id);
  }
}
