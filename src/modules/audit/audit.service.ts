import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';
import { LogsStatus, Prisma } from '@prisma/client';
import { CreateAuditDto } from './dto/create-audit.dto';
import { UpdateAuditDto } from './dto/update-audit.dto';
import { PrismaService } from 'providers/prisma/prisma.service';
import type { AuthUserContext } from '../../common/auth/auth-user-context';
import { normalizeClientIp, resolveClientIp } from '../../common/http/client-ip';

type RequestWithUser = Request & { user?: AuthUserContext };

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prismaService: PrismaService) {}

  private toClientAuditLog(audit: any) {
    return {
      id: audit.id,
      userId: audit.actor_id,
      userName: audit.actor_name,
      role: String(audit.actor_role).toUpperCase(),
      action: String(audit.action).toUpperCase(),
      resource: String(audit.resource).toUpperCase(),
      resourceId: null,
      detail: audit.description,
      ip: normalizeClientIp(audit.ip_address) ?? audit.ip_address ?? 'unknown',
      userAgent: audit.user_agent,
      deviceLabel: this.deviceLabelFromUserAgent(audit.user_agent),
      hospitalId: audit.hospital_id,
      hospitalName: audit.hospital?.name,
      timestamp: audit.created_at.toISOString(),
      status: audit.status === 'error' ? 'failed' : 'success',
    };
  }

  async create(dto: CreateAuditDto) {
    const audit = await this.prismaService.auditLogs.create({ data: dto });
    const withHospital = await this.prismaService.auditLogs.findUnique({
      where: { id: audit.id },
      include: { hospital: true },
    });
    if (!withHospital) throw new NotFoundException('Audit logs not found');
    return this.toClientAuditLog(withHospital);
  }

  async findAll(query?: {
    userId?: string;
    role?: string;
    action?: string;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
  }) {
    const where: Record<string, unknown> = {};

    if (query?.userId) where.actor_id = query.userId;
    if (query?.role) {
      where.actor_role = { equals: query.role, mode: 'insensitive' };
    }
    if (query?.action) {
      where.action = { equals: query.action, mode: 'insensitive' };
    }
    if (query?.status) {
      where.status = query.status === 'failed' ? 'error' : query.status;
    }

    if (query?.dateFrom || query?.dateTo) {
      where.created_at = {
        ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
        ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
      };
    }

    const data = await this.prismaService.auditLogs.findMany({
      where,
      include: { hospital: true },
      orderBy: { created_at: 'desc' },
    });

    return data.map((item) => this.toClientAuditLog(item));
  }

  async findOne(id: string) {
    const audit = await this.prismaService.auditLogs.findUnique({
      where: { id },
      include: { hospital: true },
    });
    if (!audit) throw new NotFoundException('Audit logs not found');
    return this.toClientAuditLog(audit);
  }

  async update(id: string, dto: UpdateAuditDto) {
    await this.findOne(id);
    await this.prismaService.auditLogs.update({ where: { id }, data: dto });
    return this.findOne(id);
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prismaService.auditLogs.delete({ where: { id } });
  }

  private normalizeUserAgent(ua: unknown): string {
    return String(ua ?? '')
      .trim()
      .toLowerCase()
      .slice(0, 400);
  }

  private deviceLabelFromUserAgent(ua: string): string {
    const raw = String(ua ?? '').trim().slice(0, 500);
    if (!raw) return "Noma'lum qurilma";

    const browser = this.detectBrowserFromUa(raw);
    const os = this.detectOsFromUa(raw);
    if (browser && os) return `${browser} · ${os}`;
    if (browser) return browser;
    if (os) return os;
    if (raw.length > 56) return `${raw.slice(0, 53)}…`;
    return raw;
  }

  private detectBrowserFromUa(ua: string): string {
    if (/edg\//i.test(ua)) return 'Edge';
    if (/opr\//i.test(ua) || /opera/i.test(ua)) return 'Opera';
    if (/crios/i.test(ua)) return 'Chrome';
    if (/fxios/i.test(ua)) return 'Firefox';
    if (/chrome|chromium/i.test(ua) && !/edg\//i.test(ua)) return 'Chrome';
    if (/firefox/i.test(ua)) return 'Firefox';
    if (/safari/i.test(ua) && !/chrome|chromium|crios/i.test(ua)) return 'Safari';
    if (/msie|trident/i.test(ua)) return 'Internet Explorer';
    if (/mobile/i.test(ua)) return 'Mobil brauzer';
    return '';
  }

  private detectOsFromUa(ua: string): string {
    if (/iphone/i.test(ua)) return 'iPhone';
    if (/ipad/i.test(ua)) return 'iPad';
    if (/ipod/i.test(ua)) return 'iPod';
    if (/android/i.test(ua)) {
      const ver = ua.match(/android\s+([\d.]+)/i)?.[1];
      return ver ? `Android ${ver.split('.')[0]}` : 'Android';
    }
    if (/windows nt 10|windows nt 11/i.test(ua)) return 'Windows';
    if (/windows/i.test(ua)) return 'Windows';
    if (/mac os x|macintosh/i.test(ua)) return 'macOS';
    if (/linux/i.test(ua)) return 'Linux';
    if (/cros/i.test(ua)) return 'ChromeOS';
    return '';
  }

  /**
   * Auditdagi muvaffaqiyatli LOGIN yozuvlari (kirish tarixi).
   * `isCurrent` — so‘rov IP + User-Agent bilan mos kelgan eng yangi qator.
   */
  async findRecentLoginSessionsForUser(
    actorUserId: string,
    req: Request,
    limit = 20,
  ): Promise<
    Array<{
      id: string;
      ip: string;
      userAgent: string;
      deviceLabel: string;
      signedInAt: string;
      isCurrent: boolean;
    }>
  > {
    const take = Math.min(Math.max(limit, 1), 50);
    const rows = await this.prismaService.auditLogs.findMany({
      where: {
        actor_id: actorUserId,
        action: 'LOGIN',
        status: LogsStatus.success,
        resource: 'AUTH',
      },
      orderBy: { created_at: 'desc' },
      take,
      select: {
        id: true,
        created_at: true,
        ip_address: true,
        user_agent: true,
      },
    });

    const currentIp = resolveClientIp(req);
    const currentUa = this.normalizeUserAgent(req.headers['user-agent']);
    let currentMarked = false;

    return rows.map((row) => {
      const rowUa = this.normalizeUserAgent(row.user_agent);
      const isMatch = row.ip_address === currentIp && rowUa === currentUa;
      const isCurrent = isMatch && !currentMarked;
      if (isCurrent) currentMarked = true;
      return {
        id: row.id,
        ip: row.ip_address,
        userAgent: row.user_agent,
        deviceLabel: this.deviceLabelFromUserAgent(row.user_agent),
        signedInAt: row.created_at.toISOString(),
        isCurrent,
      };
    });
  }

  /** Kasalxona konteksti yo‘q bo‘lganda (masalan, super-admin) birinchi kasalxona id. */
  async resolveFallbackHospitalId(): Promise<string | null> {
    const row = await this.prismaService.hospitals.findFirst({
      select: { id: true },
      orderBy: { created_at: 'asc' },
    });
    return row?.id ?? null;
  }

  async resolveHospitalIdForUserId(userId: string): Promise<string | null> {
    const user = await this.prismaService.users.findUnique({
      where: { id: userId },
      include: { admins: true, doctors: true },
    });
    if (!user) return this.resolveFallbackHospitalId();
    const hid = user.doctors[0]?.hospital_id ?? user.admins[0]?.hospital_id ?? null;
    if (hid) return hid;
    return this.resolveFallbackHospitalId();
  }

  private async resolveActorDisplayName(userId: string): Promise<string> {
    const summary = await this.getActorSummaryForAudit(userId);
    return summary.actorName;
  }

  /** Login / logout uchun ism, rol va kasalxona konteksti. */
  async getActorSummaryForAudit(userId: string): Promise<{
    actorName: string;
    actorRole: string;
    hospitalId: string | null;
  }> {
    const user = await this.prismaService.users.findUnique({
      where: { id: userId },
      include: { admins: true, doctors: true },
    });
    if (!user) {
      return { actorName: 'unknown', actorRole: 'UNKNOWN', hospitalId: null };
    }
    const actorRole =
      user.role === 'doctor'
        ? 'DOCTOR'
        : user.admins[0]?.is_super
          ? 'SUPER_ADMIN'
          : 'HOSPITAL_ADMIN';
    const actorName = (
      user.doctors[0]?.full_name?.trim() ||
      user.admins[0]?.full_name?.trim() ||
      user.phone_number ||
      'user'
    ).slice(0, 200);
    const hospitalId =
      user.doctors[0]?.hospital_id ?? user.admins[0]?.hospital_id ?? null;
    return { actorName, actorRole, hospitalId };
  }

  /**
   * Login/logout/parol auditlari uchun kasalxona id: SUPER_ADMIN uchun majburiy emas (null bo‘lishi mumkin).
   */
  async getAuthAuditContext(userId: string): Promise<{
    hospitalId: string | null;
    actorName: string;
    actorRole: string;
  }> {
    const summary = await this.getActorSummaryForAudit(userId);
    const hospitalId =
      summary.hospitalId ??
      (summary.actorRole === 'SUPER_ADMIN'
        ? null
        : await this.resolveFallbackHospitalId());
    return {
      hospitalId,
      actorName: summary.actorName,
      actorRole: summary.actorRole,
    };
  }

  /**
   * JWT bilan himoyalangan so‘rovlarda amallarni yozib qoldirish (xatolikda ham chaqirish mumkin).
   */
  async recordFromRequest(
    req: RequestWithUser,
    input: {
      action: string;
      resource: string;
      description: string;
      hospitalId?: string | null;
      old_data?: Record<string, unknown>;
      new_data?: Record<string, unknown>;
      status?: LogsStatus;
    },
  ): Promise<void> {
    const user = req.user;
    if (!user) {
      this.logger.debug('recordFromRequest: request.user yo‘q, audit o‘tkazib yuborildi');
      return;
    }
    const isSuperAdmin = user.role === 'SUPER_ADMIN';
    let hospitalId: string | null =
      (input.hospitalId && String(input.hospitalId).trim()) ||
      (user.hospitalId && String(user.hospitalId).trim()) ||
      null;

    if (!hospitalId && !isSuperAdmin) {
      hospitalId = await this.resolveFallbackHospitalId();
    }

    if (!hospitalId && !isSuperAdmin) {
      this.logger.warn('Audit: hospital_id topilmadi, yozuv saqlanmadi');
      return;
    }
    const actorName = await this.resolveActorDisplayName(user.userId);
    const ip = resolveClientIp(req);
    const ua = String(req.headers['user-agent'] ?? 'unknown').slice(0, 500);
    try {
      await this.prismaService.auditLogs.create({
        data: {
          actor_id: user.userId,
          actor_name: actorName,
          actor_role: user.role,
          action: input.action.slice(0, 64),
          resource: input.resource.slice(0, 64),
          hospital_id: hospitalId,
          description: input.description.slice(0, 2000),
          ip_address: ip.slice(0, 100),
          user_agent: ua,
          status: input.status ?? LogsStatus.success,
          old_data: input.old_data as Prisma.InputJsonValue | undefined,
          new_data: input.new_data as Prisma.InputJsonValue | undefined,
        },
      });
    } catch (error) {
      this.logger.warn(`Audit yozishda xato: ${(error as Error).message}`);
    }
  }

  /**
   * Login / logout kabi JWT dan oldingi yoki maxsus kontekstlar.
   */
  async recordAuthEvent(
    req: Request,
    input: {
      actorId: string;
      actorName: string;
      actorRole: string;
      /** Kasalxonaga bog'liq bo'lmagan akkauntlar (masalan SUPER_ADMIN) uchun `null`. */
      hospitalId: string | null;
      action: string;
      resource: string;
      description: string;
      status?: LogsStatus;
    },
  ): Promise<void> {
    const ip = resolveClientIp(req);
    const ua = String(req.headers['user-agent'] ?? 'unknown').slice(0, 500);
    try {
      await this.prismaService.auditLogs.create({
        data: {
          actor_id: input.actorId.slice(0, 128),
          actor_name: input.actorName.slice(0, 200),
          actor_role: input.actorRole.slice(0, 64),
          action: input.action.slice(0, 64),
          resource: input.resource.slice(0, 64),
          hospital_id: input.hospitalId,
          description: input.description.slice(0, 2000),
          ip_address: ip.slice(0, 100),
          user_agent: ua,
          status: input.status ?? LogsStatus.success,
        },
      });
    } catch (error) {
      this.logger.warn(`Audit (auth) yozishda xato: ${(error as Error).message}`);
    }
  }
}
