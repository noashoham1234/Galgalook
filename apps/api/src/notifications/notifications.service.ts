import { Injectable, NotFoundException } from '@nestjs/common';
import {
  CHAIR_OFFER_KINDS,
  formatAssetCode,
  formatPatientName,
  formatSeatSize,
  normalizeLoginName,
  PASSWORD_REQUEST_COOLDOWN_MINUTES,
  type AppNotification,
  type NotificationKind,
  type NotificationsResponse,
} from '@galgalook/shared';
import { writeAudit } from '../audit/write-audit.ts';
import { PrismaService } from '../prisma/prisma.service.ts';
import { chairInclude, chairLocation, chairStatus } from '../wheelchairs/wheelchair-views.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Requests per IP address in 10 minutes before "שכחתי סיסמה" is silently ignored from there. */
const REQUESTS_PER_IP = 20;
const IP_WINDOW_MS = 10 * 60_000;

/** The bell: in-app notifications, and "שכחתי סיסמה" requests that create them. */
@Injectable()
export class NotificationsService {
  private readonly requestsByIp = new Map<string, number[]>();

  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<NotificationsResponse> {
    // The bell shows only what still matters (after the 4R review, 2026-12-03); the rows are never
    // deleted. Gone: a handled notice (password reset done, temporary chair returned), a status
    // notice once read, a matching chair that is no longer available or whose request is closed.
    // The record of requests is the "היסטוריה" tab of "בקשות לכיסאות".
    // Password reset requests: the physio manager only (2026-12-15) – earlier ones of other roles stay hidden.
    const me = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    const [rows] = await Promise.all([
      this.prisma.notification.findMany({
        where: {
          userId,
          resolvedAt: null,
          OR: [{ kind: { notIn: ['chair_request_status', 'physio_request_status'] } }, { readAt: null }],
          ...(me?.role === 'physio_manager' ? {} : { kind: { not: 'password_reset_request' } }),
        },
        include: {
          subjectUser: { select: { id: true, fullName: true } },
          chairRequest: {
            include: {
              patient: { include: { department: true, assignments: { where: { endedAt: null, temporary: false }, include: { wheelchair: { select: { id: true, assetNumber: true } } } } } },
              model: { select: { name: true } },
              seatSize: true,
            },
          },
          wheelchair: { include: chairInclude },
          physioRequest: { include: { patient: { include: { department: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    ]);
    const all: AppNotification[] = rows.map((n) => {
      const r = n.chairRequest;
      const chair = n.wheelchair;
      return {
        id: n.id,
        kind: n.kind as NotificationKind,
        createdAt: n.createdAt.toISOString(),
        readAt: n.readAt?.toISOString() ?? null,
        subject: n.subjectUser,
        request: r
          ? {
              id: r.id,
              patientId: r.patient.id,
              patientDisplayName: formatPatientName(r.patient),
              patientDepartmentName: r.patient.department.name,
              patientActive: r.patient.active,
              patientChair: r.patient.assignments[0]
                ? { id: r.patient.assignments[0].wheelchair.id, assetCode: formatAssetCode(r.patient.assignments[0].wheelchair.assetNumber) }
                : null,
              modelName: r.model.name,
              seatSizeLabel: formatSeatSize(r.seatSize),
              urgency: r.urgency,
              active: r.status === 'open' || r.status === 'ordered',
              status: r.status,
            }
          : null,
        requestStatus: n.requestStatus,
        physioRequest: n.physioRequest
          ? {
              id: n.physioRequest.id,
              number: n.physioRequest.requestNumber,
              patientId: n.physioRequest.patient.id,
              patientDisplayName: formatPatientName(n.physioRequest.patient),
              departmentName: n.physioRequest.patient.department.name,
              source: n.physioRequest.source,
              status: n.physioRequest.status,
              doneNote: n.physioRequest.doneNote,
            }
          : null,
        physioRequestStatus: n.physioRequestStatus,
        // Whether the chair is STILL available now (someone may have taken it since).
        chair: chair
          ? {
              id: chair.id,
              assetCode: formatAssetCode(chair.assetNumber),
              modelName: chair.model.name,
              seatSizeLabel: formatSeatSize(chair.seatSize),
              locationName: chairLocation(chair)?.name ?? null,
              stillAvailable: chairStatus(chair) === 'available',
              holder: chair.assignments[0] ? { id: chair.assignments[0].patient.id, displayName: formatPatientName(chair.assignments[0].patient) } : null,
            }
          : null,
      };
    });
    // "פניות לפיזיותרפיה" (2026-12-15): one request = one notice – of its unread step notices only the
    // newest is shown (the rows are newest first); reading it reads the others (markRead).
    const seenPhysio = new Set<string>();
    const relevant = all.filter((n) => {
      if (n.kind === 'physio_request_status' && n.physioRequest) {
        if (seenPhysio.has(n.physioRequest.id)) return false;
        seenPhysio.add(n.physioRequest.id);
      }
      // "הכיסא שביקשת הגיע": the request is already "התקבל" – shown while that chair is still free (2026-12-08).
      if (n.kind === 'requested_chair_arrived') return Boolean(n.chair?.stillAvailable);
      if (CHAIR_OFFER_KINDS.includes(n.kind)) return Boolean(n.chair?.stillAvailable && n.request?.active);
      // "בקשה חדשה לכיסא": while it is still "פתוחה" (once handled, its record is in "היסטוריה").
      if (n.kind === 'new_chair_request') return n.request?.status === 'open';
      // "פנייה חדשה לפיזיותרפיה": while it is not handled yet (its record stays in the requests screen).
      if (n.kind === 'physio_request_new') return n.physioRequest !== null && n.physioRequest.status !== 'done';
      return true;
    });
    return { items: relevant.slice(0, 30), unread: relevant.filter((n) => !n.readAt).length };
  }

  async markRead(userId: string, id: string): Promise<NotificationsResponse> {
    const notice = UUID.test(id) ? await this.prisma.notification.findFirst({ where: { id, userId }, select: { kind: true, physioRequestId: true } }) : null;
    // A step notice of a physio request stands for all its unread step notices (one request = one notice).
    const where =
      notice?.kind === 'physio_request_status' && notice.physioRequestId
        ? { userId, readAt: null, kind: 'physio_request_status' as const, physioRequestId: notice.physioRequestId }
        : { id, userId, readAt: null };
    if (!notice) throw new NotFoundException('ההודעה לא נמצאה.');
    await this.prisma.notification.updateMany({ where, data: { readAt: new Date() } });
    return this.list(userId);
  }

  async markAllRead(userId: string): Promise<NotificationsResponse> {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
    return this.list(userId);
  }

  private ipAllowed(ip: string, now: number): boolean {
    const recent = (this.requestsByIp.get(ip) ?? []).filter((t) => now - t < IP_WINDOW_MS);
    recent.push(now);
    this.requestsByIp.set(ip, recent);
    return recent.length <= REQUESTS_PER_IP;
  }

  /**
   * "שכחתי סיסמה": tells every active physio manager (bell) – management manages users but does not get
   * these requests (user, 2026-12-15). The caller always
   * gets the same answer, so it cannot be used to find out which names exist.
   * At most one request per name in PASSWORD_REQUEST_COOLDOWN_MINUTES; unknown
   * or deactivated names do nothing.
   */
  async requestPasswordReset(fullName: string, ip: string): Promise<void> {
    const now = Date.now();
    if (!this.ipAllowed(ip, now)) return;
    const user = await this.prisma.user.findUnique({ where: { loginName: normalizeLoginName(fullName) } });
    if (!user || !user.active) return;
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('galgalook:password-requests'))`;
      const since = new Date(now - PASSWORD_REQUEST_COOLDOWN_MINUTES * 60_000);
      // One open request is enough; a handled one does not block a new request later.
      const recent = await tx.notification.count({
        where: { subjectUserId: user.id, kind: 'password_reset_request', createdAt: { gt: since }, resolvedAt: null },
      });
      if (recent > 0) return;
      const managers = await tx.user.findMany({
        where: { active: true, role: 'physio_manager', id: { not: user.id } },
        select: { id: true },
      });
      if (managers.length > 0) {
        await tx.notification.createMany({
          data: managers.map((m) => ({ userId: m.id, kind: 'password_reset_request', subjectUserId: user.id })),
        });
      }
      await writeAudit(tx, {
        actorId: null,
        action: 'auth.password_reset_requested',
        entityType: 'user',
        entityId: user.id,
        targetUserId: user.id,
        after: { notified: managers.length },
      });
    });
  }
}
