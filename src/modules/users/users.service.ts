import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { Roles } from '@prisma/client';
import { UpdateUserDto } from './dto/update-user.dto';
import * as bcrypt from 'bcrypt';
import { PrismaService } from 'providers/prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prismaService: PrismaService) {}

  /** Admin profili faqat `role: admin` (+ `Admins` qatori). Super admin: `is_super: true`. */
  private isAdminRole(role: Roles): boolean {
    return role === Roles.admin;
  }

  async create(dto: CreateUserDto) {
    const existingUser = await this.prismaService.users.findUnique({
      where: { phone_number: dto.phone_number },
    });
    if (existingUser) {
      throw new ConflictException('User already exists');
    }

    if (dto.role === Roles.super_admin) {
      throw new BadRequestException(
        'Super admin uchun role: "admin" va is_super: true yuboring (role super_admin emas)',
      );
    }

    if (dto.is_super && dto.role !== Roles.admin) {
      throw new BadRequestException('is_super faqat role: "admin" bilan ishlatiladi');
    }

    const wantsAdmin = this.isAdminRole(dto.role);
    const isSuper = Boolean(dto.is_super);
    const hospitalId = isSuper ? null : (dto.hospital_id ?? null);

    if (wantsAdmin && !isSuper && !hospitalId) {
      throw new BadRequestException(
        'Kasalxona admini uchun hospital_id majburiy',
      );
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    return this.prismaService.$transaction(async (tx) => {
      const user = await tx.users.create({
        data: {
          phone_number: dto.phone_number,
          password: hashedPassword,
          role: dto.role,
        },
      });

      if (!wantsAdmin) {
        return user;
      }

      const fullName = dto.full_name?.trim();
      const admin = await tx.admins.create({
        data: {
          user_id: user.id,
          is_super: isSuper,
          hospital_id: hospitalId,
          ...(fullName ? { full_name: fullName } : {}),
        },
      });

      return {
        id: admin.id,
        user_id: admin.user_id,
        phone_number: user.phone_number,
        role: user.role,
        is_active: user.is_active,
        is_super: admin.is_super,
        hospital_id: admin.hospital_id,
        full_name: admin.full_name,
        created_at: admin.created_at,
        updated_at: admin.updated_at,
      };
    });
  }

  async findAll() {
    return this.prismaService.users.findMany({
      orderBy: { created_at: 'desc' },
    });
  }

  async findOne(id: string) {
    const user = await this.prismaService.users.findUnique({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const { password: _, ...result } = user;
    return result;
  }

  async update(id: string, dto: UpdateUserDto) {
    await this.findOne(id);

    let data: any = { ...dto };
    delete data.full_name;

    if (dto.password) {
      data.password = await bcrypt.hash(dto.password, 10);
    }

    if (dto.phone_number) {
      data.phone_number = dto.phone_number.replace(/\s+/g, '');
    }

    const user = await this.prismaService.users.update({
      where: { id },
      data,
    });

    if (dto.full_name !== undefined) {
      const trimmed = dto.full_name?.trim();
      await this.prismaService.admins.updateMany({
        where: { user_id: id },
        data: { full_name: trimmed && trimmed.length > 0 ? trimmed : null },
      });
    }

    const { password: _, ...result } = user;
    return result;
  }

  async remove(id: string) {
    await this.findOne(id);

    return await this.prismaService.users.delete({
      where: { id },
    });
  }
}
