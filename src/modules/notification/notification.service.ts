import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { UpdateNotificationDto } from './dto/update-notification.dto';
import { PrismaService } from 'providers/prisma/prisma.service';
import { RecipientType } from '@prisma/client';
import type { AuthUserContext } from '../../common/auth/auth-user-context';

@Injectable()
export class NotificationService {
  constructor(private readonly prismaService: PrismaService) {}

  private mapRecipientRole(
    recipientType: RecipientType,
  ): 'doctor' | 'hospital_admin' {
    return recipientType === RecipientType.doctor ? 'doctor' : 'hospital_admin';
  }

  private mapPriority(name?: string | null): 'low' | 'medium' | 'high' | 'critical' {
    const value = (name ?? '').toLowerCase();
    if (value.includes('kritik') || value.includes('critical')) return 'critical';
    if (value.includes('yuqori') || value.includes('high')) return 'high';
    if (
      value.includes("o'rta") ||
      value.includes('orta') ||
      value.includes('medium') ||
      value.includes('oddiy') ||
      value.includes('normal')
    ) {
      return 'medium';
    }
    return 'low';
  }

  private mapCategory(
    name?: string | null,
  ): 'patient' | 'doctor' | 'hospital' | 'system' | 'security' | 'appointment' {
    const value = (name ?? '').toLowerCase();
    if (value.includes('bemor') || value.includes('patient')) return 'patient';
    if (value.includes('shifokor') || value.includes('doctor')) return 'doctor';
    if (value.includes('kasalxona') || value.includes('hospital')) return 'hospital';
    if (value.includes('xavfsizlik') || value.includes('security')) return 'security';
    if (value.includes('navbat') || value.includes('appointment')) return 'appointment';
    return 'system';
  }

  private mapNotification(item: any) {
    const created = item.created_at ? new Date(item.created_at) : new Date();
    const isoDate = created.toISOString();
    return {
      id: item.id,
      role: this.mapRecipientRole(item.recipient_type),
      senderRole: 'super_admin',
      senderName: 'System',
      hospitalId: item.hospital_id,
      type: 'system',
      priority: this.mapPriority(item.priorities?.name),
      category: this.mapCategory(item.categories?.name),
      title: item.title,
      message: item.message,
      date: isoDate.slice(0, 10),
      time: created.toTimeString().slice(0, 5),
      read: Boolean(item.is_read),
    };
  }

  async create(dto: CreateNotificationDto) {
    let hospitalId = dto.hospital_id;
    if (!hospitalId) {
      const fallbackHospital = await this.prismaService.hospitals.findFirst({
        select: { id: true },
      });
      if (!fallbackHospital) {
        throw new NotFoundException('No hospital found for notification');
      }
      hospitalId = fallbackHospital.id;
    }

    const notification = await this.prismaService.notifications.create({
      data: {
        hospital_id: hospitalId,
        recipient_type:
          dto.recipient_type === RecipientType.doctor
            ? RecipientType.doctor
            : RecipientType.admin,
        recipient_id: dto.recipient_id ?? 'system',
        title: dto.title,
        message: dto.message,
        category_id: dto.category_id,
        priority_id: dto.priority_id,
        is_read: dto.is_read ?? dto.read ?? false,
      },
      include: { categories: true, hospitals: true, priorities: true },
    });
    return this.mapNotification(notification);
  }

  /** Ro‘yxat: super — hammasi; HA — o‘z shifoxonasi; shifokor — faqat o‘ziga tegishli. */
  async findAllForUser(ctx: AuthUserContext) {
    const include = { categories: true, hospitals: true, priorities: true } as const;
    const orderBy = { created_at: 'desc' as const };

    if (ctx.role === 'SUPER_ADMIN') {
      const notifications = await this.prismaService.notifications.findMany({
        include,
        orderBy,
      });
      return notifications.map((item) => this.mapNotification(item));
    }

    if (ctx.role === 'HOSPITAL_ADMIN') {
      if (!ctx.hospitalId) return [];
      const notifications = await this.prismaService.notifications.findMany({
        where: { hospital_id: ctx.hospitalId },
        include,
        orderBy,
      });
      return notifications.map((item) => this.mapNotification(item));
    }

    if (ctx.role === 'DOCTOR') {
      const doctor = await this.prismaService.doctors.findFirst({
        where: { user_id: ctx.userId },
        select: { id: true, hospital_id: true },
      });
      if (!doctor) return [];
      const notifications = await this.prismaService.notifications.findMany({
        where: {
          hospital_id: doctor.hospital_id,
          recipient_type: RecipientType.doctor,
          OR: [{ recipient_id: doctor.id }, { recipient_id: ctx.userId }],
        },
        include,
        orderBy,
      });
      return notifications.map((item) => this.mapNotification(item));
    }

    return [];
  }

  async findOne(id: string) {
    const notification = await this.prismaService.notifications.findUnique({
      where: { id },
      include: { categories: true, hospitals: true, priorities: true },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found');
    }
    return this.mapNotification(notification);
  }

  async update(id: string, dto: UpdateNotificationDto) {
    await this.findOne(id);
    const updated = await this.prismaService.notifications.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.message !== undefined ? { message: dto.message } : {}),
        ...((dto.is_read !== undefined || dto.read !== undefined)
          ? {
              is_read: dto.is_read ?? dto.read,
              read_at: dto.is_read ?? dto.read ? new Date() : null,
            }
          : {}),
      },
      include: { categories: true, hospitals: true, priorities: true },
    });
    return this.mapNotification(updated);
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prismaService.notifications.delete({
      where: { id },
      include: { categories: true, hospitals: true, priorities: true },
    });
  }

  async markAsRead(id: string) {
    await this.findOne(id);

    return this.prismaService.notifications.update({
      where: { id },
      data: {
        is_read: true,
        read_at: new Date(),
      },
    });
  }
}