import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from 'providers/prisma/prisma.service';
import { CreateAdminDto } from './dto/create-admin.dto';
import { UpdateAdminDto } from './dto/update-admin.dto';
import * as bcrypt from 'bcrypt';

@Injectable()
export class AdminService {
  constructor(private readonly prismaService: PrismaService) {}

  async create(dto: CreateAdminDto) {
    const exist = await this.prismaService.admins.findUnique({
      where: { user_id: dto.user_id },
    });
    if (exist) throw new ConflictException('Admin already exist');
    const admin = await this.prismaService.admins.create({ data: dto });
    return admin;
  }

  async findAll() {
    return this.prismaService.admins.findMany({
      include: {
        hospital: true,
        users: { select: { phone_number: true } },
      },
    });
  }

  async findOne(id: string) {
    const admin = await this.prismaService.admins.findUnique({
      where: { id },
      include: {
        hospital: true,
        users: { select: { phone_number: true } },
      },
    });
    if (!admin) throw new NotFoundException('Admin not found');
    return admin;
  }

  async update(id: string, dto: UpdateAdminDto) {
    await this.findOne(id);
    return this.prismaService.admins.update({ where: { id }, data: dto });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prismaService.admins.delete({ where: { id } });
  }
}
