import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  ACCESSORY_NAME_TAKEN,
  ACCESSIBILITY_REVIEW_DATE,
  INSTITUTION_DEFAULTS,
  type AccessibilityStatementInfo,
  parseImageDataUrl,
  type AccessoryRow,
  type InstitutionSettings,
  type UpdateInstitutionInput,
  type updateInstitutionSchema,
} from '@galgalook/shared';
import type { z } from 'zod';

import { writeAudit } from '../audit/write-audit.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { PrismaService } from '../prisma/prisma.service.ts';

type Tx = Prisma.TransactionClient;
type InstitutionValues = z.output<typeof updateInstitutionSchema>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SETTINGS_ID = 1;

export const SETTINGS_MESSAGES = {
  badImage: 'הקובץ אינו תמונת PNG או JPG תקינה.',
  accessoryNotFound: 'הציוד לא נמצא.',
  pictureMissing: 'יש להעלות תמונת רקע, או לבחור רקע אחר.',
  colorMissing: 'יש לבחור צבע רקע.',
} as const;

/** The file really is what its type says (PNG / JPEG signature) – not only the name. */
function decodeImage(dataUrl: string, field: string): { bytes: Uint8Array<ArrayBuffer>; mime: string } {
  const parsed = parseImageDataUrl(dataUrl);
  const bytes = parsed ? new Uint8Array(Buffer.from(parsed.base64, 'base64')) : new Uint8Array();
  const png = bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const jpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!parsed || (parsed.mime === 'image/png' ? !png : !jpeg)) {
    throw new BadRequestException({ statusCode: 400, message: SETTINGS_MESSAGES.badImage, errors: [{ path: field, message: SETTINGS_MESSAGES.badImage }] });
  }
  return { bytes, mime: parsed.mime };
}

const toDataUrl = (bytes: Uint8Array | null, mime: string | null) =>
  bytes && mime ? `data:${mime};base64,${Buffer.from(bytes).toString('base64')}` : null;

const badSetting = (path: string, message: string) => new BadRequestException({ statusCode: 400, message, errors: [{ path, message }] });

const nameTaken = () =>
  new ConflictException({ statusCode: 409, message: ACCESSORY_NAME_TAKEN, errors: [{ path: 'name', message: ACCESSORY_NAME_TAKEN }] });

/** "הגדרות מוסד" and the accessories catalog ("ציוד נלווה"). */
@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async institution(): Promise<InstitutionSettings> {
    const row = await this.prisma.institutionSettings.findUnique({ where: { id: SETTINGS_ID } });
    return {
      name: row?.name ?? null,
      logo: toDataUrl(row?.logo ?? null, row?.logoMime ?? null),
      background: toDataUrl(row?.background ?? null, row?.backgroundMime ?? null),
      backgroundMode: row?.backgroundMode ?? 'none',
      backgroundColor: row?.backgroundColor ?? null,
      stripColor: row?.stripColor ?? INSTITUTION_DEFAULTS.stripColor,
      departmentColor: row?.departmentColor ?? INSTITUTION_DEFAULTS.departmentColor,
      maintenanceFormUrl: row?.maintenanceFormUrl ?? null,
      accessibilityCoordinator: {
        name: row?.accessibilityCoordinatorName ?? null,
        phone: row?.accessibilityCoordinatorPhone ?? null,
        email: row?.accessibilityCoordinatorEmail ?? null,
      },
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }

  /** "הצהרת נגישות" (6c, public): the institution's name and its accessibility coordinator only. */
  async accessibilityStatement(): Promise<AccessibilityStatementInfo> {
    const row = await this.prisma.institutionSettings.findUnique({
      where: { id: SETTINGS_ID },
      select: { name: true, accessibilityCoordinatorName: true, accessibilityCoordinatorPhone: true, accessibilityCoordinatorEmail: true },
    });
    return {
      institutionName: row?.name ?? null,
      coordinator: { name: row?.accessibilityCoordinatorName ?? null, phone: row?.accessibilityCoordinatorPhone ?? null, email: row?.accessibilityCoordinatorEmail ?? null },
      reviewedOn: ACCESSIBILITY_REVIEW_DATE,
    };
  }

  /**
   * Saves the settings. Images: a data URL replaces, null removes, missing keeps.
   * The audit log records the texts/colors and only WHETHER an image changed.
   */
  async updateInstitution(actorId: string, values: InstitutionValues): Promise<InstitutionSettings> {
    const logo = typeof values.logo === 'string' ? decodeImage(values.logo, 'logo') : values.logo;
    const background = typeof values.background === 'string' ? decodeImage(values.background, 'background') : values.background;
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.institutionSettings.findUnique({ where: { id: SETTINGS_ID } });
      // The name-label background: none / color / the picture. Missing = keep; removing the
      // picture while it is in use falls back to "ללא רקע".
      const hasPicture = background === undefined ? Boolean(current?.background) : background !== null;
      const backgroundColor = values.backgroundColor === undefined ? (current?.backgroundColor ?? null) : values.backgroundColor;
      let backgroundMode = values.backgroundMode ?? current?.backgroundMode ?? 'none';
      if (backgroundMode === 'image' && !hasPicture) {
        if (values.backgroundMode === 'image') throw badSetting('background', SETTINGS_MESSAGES.pictureMissing);
        backgroundMode = 'none';
      }
      if (backgroundMode === 'color' && !backgroundColor) throw badSetting('backgroundColor', SETTINGS_MESSAGES.colorMissing);
      const data = {
        name: values.name,
        stripColor: values.stripColor,
        departmentColor: values.departmentColor,
        backgroundMode,
        backgroundColor,
        ...(values.maintenanceFormUrl === undefined ? {} : { maintenanceFormUrl: values.maintenanceFormUrl }),
        ...(values.accessibilityCoordinator === undefined
          ? {}
          : {
              accessibilityCoordinatorName: values.accessibilityCoordinator.name,
              accessibilityCoordinatorPhone: values.accessibilityCoordinator.phone,
              accessibilityCoordinatorEmail: values.accessibilityCoordinator.email,
            }),
        updatedById: actorId,
        ...(logo === undefined ? {} : logo === null ? { logo: null, logoMime: null } : { logo: logo.bytes, logoMime: logo.mime }),
        ...(background === undefined
          ? {}
          : background === null
            ? { background: null, backgroundMime: null }
            : { background: background.bytes, backgroundMime: background.mime }),
      };
      await tx.institutionSettings.upsert({ where: { id: SETTINGS_ID }, create: { id: SETTINGS_ID, ...data }, update: data });
      const snapshot = (
        r: {
          name: string | null;
          stripColor: string;
          departmentColor: string;
          backgroundMode?: string;
          backgroundColor?: string | null;
          maintenanceFormUrl?: string | null;
          accessibilityCoordinatorName?: string | null;
          accessibilityCoordinatorPhone?: string | null;
          accessibilityCoordinatorEmail?: string | null;
        } | null,
      ) => ({
        name: r?.name ?? null,
        stripColor: r?.stripColor ?? INSTITUTION_DEFAULTS.stripColor,
        departmentColor: r?.departmentColor ?? INSTITUTION_DEFAULTS.departmentColor,
        backgroundMode: r?.backgroundMode ?? 'none',
        backgroundColor: r?.backgroundColor ?? null,
        maintenanceFormUrl: r?.maintenanceFormUrl ?? null,
        accessibilityCoordinator: {
          name: r?.accessibilityCoordinatorName ?? null,
          phone: r?.accessibilityCoordinatorPhone ?? null,
          email: r?.accessibilityCoordinatorEmail ?? null,
        },
      });
      await writeAudit(tx, {
        actorId,
        action: 'settings.updated',
        entityType: 'institution_settings',
        entityId: String(SETTINGS_ID),
        before: snapshot(current),
        after: {
          ...snapshot({
            ...values,
            backgroundMode,
            backgroundColor,
            maintenanceFormUrl: values.maintenanceFormUrl === undefined ? (current?.maintenanceFormUrl ?? null) : values.maintenanceFormUrl,
            accessibilityCoordinatorName: values.accessibilityCoordinator === undefined ? (current?.accessibilityCoordinatorName ?? null) : values.accessibilityCoordinator.name,
            accessibilityCoordinatorPhone: values.accessibilityCoordinator === undefined ? (current?.accessibilityCoordinatorPhone ?? null) : values.accessibilityCoordinator.phone,
            accessibilityCoordinatorEmail: values.accessibilityCoordinator === undefined ? (current?.accessibilityCoordinatorEmail ?? null) : values.accessibilityCoordinator.email,
          }),
          ...(logo === undefined ? {} : { logo: logo === null ? 'removed' : 'replaced' }),
          ...(background === undefined ? {} : { background: background === null ? 'removed' : 'replaced' }),
        },
      });
    });
    return this.institution();
  }

  // ---------- Accessories catalog ----------

  /** All accessories (also deactivated ones), with how many patients (not left) have each. */
  async accessories(): Promise<AccessoryRow[]> {
    const rows = await this.prisma.accessoryType.findMany({
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
      include: { _count: { select: { patients: { where: { patient: { active: true } } } } } },
    });
    return rows.map((r) => ({ id: r.id, name: r.name, active: r.active, patients: r._count.patients }));
  }

  private async assertAccessoryNameFree(tx: Tx, name: string, exceptId?: string) {
    const other = await tx.accessoryType.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } });
    if (other && other.id !== exceptId) throw nameTaken();
  }

  async createAccessory(actorId: string, name: string): Promise<AccessoryRow[]> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('galgalook:accessories'))`;
      await this.assertAccessoryNameFree(tx, name);
      const created = await tx.accessoryType.create({ data: { name } });
      await writeAudit(tx, { actorId, action: 'accessory.created', entityType: 'accessory', entityId: created.id, after: { name } });
    });
    return this.accessories();
  }

  /** Rename or (de)activate. A deactivated accessory stays on the chairs that have it (history), but cannot be chosen any more. */
  async updateAccessory(actorId: string, id: string, input: { name?: string; active?: boolean }): Promise<AccessoryRow[]> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('galgalook:accessories'))`;
      const current = UUID.test(id) ? await tx.accessoryType.findUnique({ where: { id } }) : null;
      if (!current) throw new NotFoundException(SETTINGS_MESSAGES.accessoryNotFound);
      if (input.name !== undefined && input.name !== current.name) await this.assertAccessoryNameFree(tx, input.name, id);
      await tx.accessoryType.update({ where: { id }, data: input });
      await writeAudit(tx, {
        actorId,
        action: 'accessory.updated',
        entityType: 'accessory',
        entityId: id,
        before: { name: current.name, active: current.active },
        after: { name: input.name ?? current.name, active: input.active ?? current.active },
      });
    });
    return this.accessories();
  }
}

export type { UpdateInstitutionInput };
