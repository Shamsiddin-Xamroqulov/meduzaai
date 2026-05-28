import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  Inject,
  forwardRef,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../../providers/prisma/prisma.service';
import type { AuthUserContext } from '../../common/auth/auth-user-context';
import { DepartmentChatGateway } from './department-chat.gateway';

const MESSAGE_PAGE_SIZE = 50;

export type DepartmentChatMessageDto = {
  id: string;
  senderUserId: string;
  senderName: string;
  senderAvatar: string;
  senderHospital: string;
  content: string;
  createdAt: string;
};

export type DepartmentChatRoomSummaryDto = {
  id: string;
  name: string;
  specialtyLabel: string;
  hospitalId: string;
  hospitalName: string;
  description: string;
  memberCount: number;
  unreadCount: number;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
};

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DR';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase() || 'DR';
}

@Injectable()
export class DepartmentChatService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => DepartmentChatGateway))
    private readonly gateway: DepartmentChatGateway,
  ) {}

  async assertCanAccessDepartment(user: AuthUserContext, departmentId: string): Promise<void> {
    const dept = await this.prisma.departments.findUnique({
      where: { id: departmentId },
      select: { id: true, hospital_id: true },
    });
    if (!dept) throw new NotFoundException('Department not found');

    if (user.role === 'SUPER_ADMIN') return;

    if (user.role === 'HOSPITAL_ADMIN') {
      if (!user.hospitalId || dept.hospital_id !== user.hospitalId) {
        throw new ForbiddenException('Cannot access this department chat');
      }
      return;
    }

    if (user.role === 'DOCTOR') {
      const doctor = await this.prisma.doctors.findFirst({
        where: { user_id: user.userId },
        select: { department_id: true },
      });
      if (!doctor || doctor.department_id !== departmentId) {
        throw new ForbiddenException('Cannot access this department chat');
      }
      return;
    }

    throw new ForbiddenException('Cannot access this department chat');
  }

  async findDoctorDepartmentId(userId: string): Promise<string | null> {
    const doctor = await this.prisma.doctors.findFirst({
      where: { user_id: userId },
      select: { department_id: true },
    });
    return doctor?.department_id ?? null;
  }

  async getMySummary(user: AuthUserContext) {
    if (user.role !== 'DOCTOR') throw new ForbiddenException();
    const doctor = await this.prisma.doctors.findFirst({
      where: { user_id: user.userId },
      include: {
        department: { include: { hospital: true } },
        hospital: true,
      },
    });
    if (!doctor) throw new NotFoundException('Doctor profile not found');

    const departmentId = doctor.department_id;
    const memberCount = await this.prisma.doctors.count({
      where: { department_id: departmentId, is_active: { not: false } },
    });

    const readState = await this.prisma.departmentChatReadState.findUnique({
      where: {
        user_id_department_id: { user_id: user.userId, department_id: departmentId },
      },
    });

    const unreadWhere =
      readState?.last_read_at != null
        ? { created_at: { gt: readState.last_read_at } }
        : {};

    const unreadCount = await this.prisma.departmentChatMessage.count({
      where: {
        department_id: departmentId,
        ...unreadWhere,
        sender_user_id: { not: user.userId },
      },
    });

    const last = await this.prisma.departmentChatMessage.findFirst({
      where: { department_id: departmentId },
      orderBy: { created_at: 'desc' },
      select: { body: true, created_at: true },
    });

    const deptName = doctor.department?.name ?? doctor.specialization;
    return {
      departmentId,
      departmentName: deptName,
      hospitalId: doctor.hospital_id,
      hospitalName: doctor.hospital?.name ?? '',
      description: `${deptName} — ${doctor.hospital?.name ?? ''}`,
      memberCount,
      unreadCount,
      onlineCount: 0,
      lastMessagePreview: last ? last.body.slice(0, 120) : null,
      lastMessageAt: last?.created_at.toISOString() ?? null,
    };
  }

  async listMyMessages(user: AuthUserContext, cursor?: string) {
    if (user.role !== 'DOCTOR') throw new ForbiddenException();
    const departmentId = await this.findDoctorDepartmentId(user.userId);
    if (!departmentId) throw new NotFoundException('Doctor department not found');
    return this.listMessagesForDepartment(user, departmentId, cursor);
  }

  async postMyMessage(user: AuthUserContext, body: string) {
    if (user.role !== 'DOCTOR') throw new ForbiddenException();
    const departmentId = await this.findDoctorDepartmentId(user.userId);
    if (!departmentId) throw new NotFoundException('Doctor department not found');
    return this.postMessage(user, departmentId, body);
  }

  async markMyRead(user: AuthUserContext) {
    if (user.role !== 'DOCTOR') throw new ForbiddenException();
    const departmentId = await this.findDoctorDepartmentId(user.userId);
    if (!departmentId) throw new NotFoundException('Doctor department not found');
    await this.markRead(user.userId, departmentId);
    return { ok: true };
  }

  async getMyMembers(user: AuthUserContext) {
    if (user.role !== 'DOCTOR') throw new ForbiddenException();
    const departmentId = await this.findDoctorDepartmentId(user.userId);
    if (!departmentId) throw new NotFoundException('Doctor department not found');
    return this.listMembersForDepartment(departmentId, user);
  }

  async listHospitalRooms(user: AuthUserContext): Promise<DepartmentChatRoomSummaryDto[]> {
    if (user.role !== 'HOSPITAL_ADMIN' || !user.hospitalId) throw new ForbiddenException();

    const departments = await this.prisma.departments.findMany({
      where: { hospital_id: user.hospitalId },
      include: { hospital: true },
      orderBy: { name: 'asc' },
    });

    const results: DepartmentChatRoomSummaryDto[] = [];
    for (const d of departments) {
      const memberCount = await this.prisma.doctors.count({
        where: { department_id: d.id, is_active: { not: false } },
      });
      const readState = await this.prisma.departmentChatReadState.findUnique({
        where: {
          user_id_department_id: { user_id: user.userId, department_id: d.id },
        },
      });
      const unreadWhere =
        readState?.last_read_at != null
          ? { created_at: { gt: readState.last_read_at } }
          : {};
      const unreadCount = await this.prisma.departmentChatMessage.count({
        where: {
          department_id: d.id,
          ...unreadWhere,
          sender_user_id: { not: user.userId },
        },
      });
      const last = await this.prisma.departmentChatMessage.findFirst({
        where: { department_id: d.id },
        orderBy: { created_at: 'desc' },
        select: { body: true, created_at: true },
      });
      results.push({
        id: d.id,
        name: d.name,
        specialtyLabel: d.name,
        hospitalId: d.hospital_id ?? user.hospitalId,
        hospitalName: d.hospital?.name ?? '',
        description: `${d.name} — ${d.hospital?.name ?? ''}`,
        memberCount,
        unreadCount,
        lastMessagePreview: last ? last.body.slice(0, 120) : null,
        lastMessageAt: last?.created_at.toISOString() ?? null,
      });
    }
    return results;
  }

  async listAllRooms(
    user: AuthUserContext,
    hospitalId?: string,
    q?: string,
  ): Promise<DepartmentChatRoomSummaryDto[]> {
    if (user.role !== 'SUPER_ADMIN') throw new ForbiddenException();

    const where: {
      hospital_id?: string;
      OR?: Array<{ name?: { contains: string; mode: 'insensitive' } }>;
    } = {};
    if (hospitalId?.trim()) where.hospital_id = hospitalId.trim();
    if (q?.trim()) {
      where.OR = [{ name: { contains: q.trim(), mode: 'insensitive' } }];
    }

    const departments = await this.prisma.departments.findMany({
      where,
      include: { hospital: true },
      orderBy: [{ hospital_id: 'asc' }, { name: 'asc' }],
      take: 500,
    });

    const results: DepartmentChatRoomSummaryDto[] = [];
    for (const d of departments) {
      const memberCount = await this.prisma.doctors.count({
        where: { department_id: d.id, is_active: { not: false } },
      });
      const readState = await this.prisma.departmentChatReadState.findUnique({
        where: {
          user_id_department_id: { user_id: user.userId, department_id: d.id },
        },
      });
      const unreadWhere =
        readState?.last_read_at != null
          ? { created_at: { gt: readState.last_read_at } }
          : {};
      const unreadCount = await this.prisma.departmentChatMessage.count({
        where: {
          department_id: d.id,
          ...unreadWhere,
          sender_user_id: { not: user.userId },
        },
      });
      const last = await this.prisma.departmentChatMessage.findFirst({
        where: { department_id: d.id },
        orderBy: { created_at: 'desc' },
        select: { body: true, created_at: true },
      });
      results.push({
        id: d.id,
        name: d.name,
        specialtyLabel: d.name,
        hospitalId: d.hospital_id ?? '',
        hospitalName: d.hospital?.name ?? '',
        description: `${d.name} — ${d.hospital?.name ?? ''}`,
        memberCount,
        unreadCount,
        lastMessagePreview: last ? last.body.slice(0, 120) : null,
        lastMessageAt: last?.created_at.toISOString() ?? null,
      });
    }
    return results;
  }

  async listRoomMessages(user: AuthUserContext, departmentId: string, cursor?: string) {
    await this.assertCanAccessDepartment(user, departmentId);
    return this.listMessagesForDepartment(user, departmentId, cursor);
  }

  async postRoomMessage(user: AuthUserContext, departmentId: string, body: string) {
    await this.assertCanAccessDepartment(user, departmentId);
    return this.postMessage(user, departmentId, body);
  }

  async markRoomRead(user: AuthUserContext, departmentId: string) {
    await this.assertCanAccessDepartment(user, departmentId);
    await this.markRead(user.userId, departmentId);
    return { ok: true };
  }

  private async markRead(userId: string, departmentId: string) {
    await this.prisma.departmentChatReadState.upsert({
      where: {
        user_id_department_id: { user_id: userId, department_id: departmentId },
      },
      create: {
        user_id: userId,
        department_id: departmentId,
        last_read_at: new Date(),
      },
      update: { last_read_at: new Date() },
    });
  }

  private async postMessage(user: AuthUserContext, departmentId: string, body: string) {
    const trimmed = body.trim();
    if (!trimmed) throw new BadRequestException('Empty message');

    const row = await this.prisma.departmentChatMessage.create({
      data: {
        department_id: departmentId,
        sender_user_id: user.userId,
        body: trimmed,
      },
    });

    const dto = await this.mapMessageRow(row.id);
    this.gateway.emitNewMessage(departmentId, dto);
    return dto;
  }

  private async listMessagesForDepartment(
    user: AuthUserContext,
    departmentId: string,
    cursor?: string,
  ): Promise<{ messages: DepartmentChatMessageDto[]; nextCursor: string | null }> {
    const take = MESSAGE_PAGE_SIZE;
    let cursorCreatedAt: Date | undefined;
    if (cursor?.trim()) {
      const cur = await this.prisma.departmentChatMessage.findFirst({
        where: { id: cursor.trim(), department_id: departmentId },
        select: { created_at: true },
      });
      if (cur) cursorCreatedAt = cur.created_at;
    }

    const rows = await this.prisma.departmentChatMessage.findMany({
      where: {
        department_id: departmentId,
        ...(cursorCreatedAt && cursor?.trim()
          ? {
              OR: [
                { created_at: { lt: cursorCreatedAt } },
                {
                  AND: [{ created_at: cursorCreatedAt }, { id: { lt: cursor.trim() } }],
                },
              ],
            }
          : {}),
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      take: take + 1,
    });

    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    const messages: DepartmentChatMessageDto[] = [];
    for (const r of page.reverse()) {
      messages.push(await this.mapMessageRow(r.id));
    }
    const oldest = page[page.length - 1];
    const nextCursor = hasMore && oldest ? oldest.id : null;
    return { messages, nextCursor };
  }

  private async mapMessageRow(id: string): Promise<DepartmentChatMessageDto> {
    const row = await this.prisma.departmentChatMessage.findUniqueOrThrow({
      where: { id },
      include: {
        sender: {
          include: {
            doctors: { include: { hospital: true } },
            admins: true,
          },
        },
        department: { include: { hospital: true } },
      },
    });
    const u = row.sender;
    const doctor = u.doctors[0];
    const admin = u.admins[0];
    const senderName =
      doctor?.full_name?.trim() ||
      admin?.full_name?.trim() ||
      u.phone_number ||
      'User';
    const senderAvatar =
      doctor?.avatar?.trim() ||
      (senderName.length <= 4 ? senderName.toUpperCase() : initialsFromName(senderName));
    const senderHospital =
      doctor?.hospital?.name || row.department?.hospital?.name || (admin?.hospital_id ? 'Admin' : '');
    return {
      id: row.id,
      senderUserId: u.id,
      senderName,
      senderAvatar,
      senderHospital,
      content: row.body,
      createdAt: row.created_at.toISOString(),
    };
  }

  async listMembersForDepartment(departmentId: string, user: AuthUserContext) {
    await this.assertCanAccessDepartment(user, departmentId);
    const doctors = await this.prisma.doctors.findMany({
      where: { department_id: departmentId, is_active: { not: false } },
      include: { hospital: true, users: true },
    });
    return doctors.map((d) => ({
      id: d.id,
      userId: d.user_id,
      name: d.full_name?.trim() || d.users.phone_number,
      avatar:
        d.avatar?.trim() ||
        initialsFromName(d.full_name?.trim() || d.users.phone_number),
      hospitalName: d.hospital?.name ?? '',
      specialty: d.specialization,
      status: 'offline' as const,
    }));
  }
}
