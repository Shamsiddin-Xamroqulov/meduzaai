import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from 'providers/prisma/prisma.service';
import { CreateHospitalDto } from './dto/create-hospital.dto';
import { UpdateHospitalDto } from './dto/update-hospital.dto';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

@Injectable()
export class HospitalService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  private startOfLocalDay(): Date {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }

  private mapHospital(
    item: {
      id: string;
      name: string;
      address: string;
      phone: string;
      is_active: boolean | null;
      created_at: Date;
      updated_at: Date;
      admins?: Array<{
        full_name: string | null;
        users: { phone_number: string } | null;
      }>;
      _count?: { doctors: number };
    },
    opts?: { doctorsCount?: number; dailyPatients?: number },
  ) {
    const admin = item.admins?.[0];
    const adminName =
      admin?.full_name?.trim() ||
      admin?.users?.phone_number ||
      '';
    const adminPhone = admin?.users?.phone_number ?? '';
    const doctorsCount = opts?.doctorsCount ?? item._count?.doctors ?? 0;
    const dailyPatients = opts?.dailyPatients ?? 0;
    return {
      id: item.id,
      name: item.name,
      address: item.address,
      phone: item.phone,
      isActive: Boolean(item.is_active),
      doctorsCount,
      dailyPatients,
      adminName,
      adminPhone,
      createdAt: item.created_at.toISOString(),
      updatedAt: item.updated_at.toISOString(),
    };
  }

  async create(dto: CreateHospitalDto) {
    const exist = await this.prismaService.hospitals.findUnique({where: {phone: dto.phone}});
    if(exist) throw new ConflictException('Hospital already exist');
    const hospital = await this.prismaService.hospitals.create({data: dto});
    return this.mapHospital(
      { ...hospital, admins: [] },
      { doctorsCount: 0, dailyPatients: 0 },
    );
  };

  async findAll(req: Request) {
    const scope = await this.resolveScope(req);
    const hospitals = await this.prismaService.hospitals.findMany({
      where: scope.isSuperAdmin ? undefined : { id: scope.hospitalId ?? undefined },
      include: {
        admins: { include: { users: true } },
        _count: { select: { doctors: true } },
      },
    });
    const since = this.startOfLocalDay();
    const dailyGroups = await this.prismaService.patientResponse.groupBy({
      by: ['hospital_id'],
      where: { created_at: { gte: since } },
      _count: { _all: true },
    });
    const dailyMap = new Map(
      dailyGroups.map((g) => [g.hospital_id, g._count._all]),
    );
    return hospitals.map((item) =>
      this.mapHospital(item, {
        doctorsCount: item._count.doctors,
        dailyPatients: dailyMap.get(item.id) ?? 0,
      }),
    );
  };

  async findOne(id: string, req?: Request) {
    if (req) {
      const scope = await this.resolveScope(req);
      if (!scope.isSuperAdmin && scope.hospitalId !== id) {
        throw new ForbiddenException('Access denied');
      }
    }
    const hospital = await this.prismaService.hospitals.findUnique({
      where: {id},
      include: {
        admins: { include: { users: true } },
        _count: { select: { doctors: true } },
      },
    });
    if(!hospital) throw new NotFoundException('Hospital not found');
    const since = this.startOfLocalDay();
    const dailyPatients = await this.prismaService.patientResponse.count({
      where: { hospital_id: id, created_at: { gte: since } },
    });
    return this.mapHospital(hospital, {
      doctorsCount: hospital._count.doctors,
      dailyPatients,
    });
  }

  async update(id: string, dto: UpdateHospitalDto) {
    await this.findOne(id);
    await this.prismaService.hospitals.update({ where: { id }, data: dto });
    return this.findOne(id);
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prismaService.hospitals.delete({where: {id}});
  }

  private async resolveScope(req: Request) {
    const accessToken = this.extractBearerToken(req);
    const refreshToken = req.cookies?.refresh_token as string | undefined;
    let payload: { sub: string };

    if (accessToken) {
      try {
        payload = await this.jwtService.verifyAsync<{ sub: string }>(accessToken, {
          secret: this.configService.get<string>('ACCESS_TOKEN_KEY'),
        });
      } catch {
        payload = await this.verifyRefreshPayload(refreshToken);
      }
    } else {
      payload = await this.verifyRefreshPayload(refreshToken);
    }

    const user = await this.prismaService.users.findUnique({
      where: { id: payload.sub },
      include: { admins: true },
    });
    if (!user) throw new UnauthorizedException('User not found');
    const admin = user.admins[0];
    if (!admin) throw new ForbiddenException('Admin profile not found');
    if (!admin.is_super && !admin.hospital_id) {
      throw new ForbiddenException('Hospital is not assigned');
    }
    return {
      isSuperAdmin: Boolean(admin.is_super),
      hospitalId: admin.hospital_id,
    };
  }

  private extractBearerToken(req: Request): string | null {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) return null;
    return header.slice(7);
  }

  private async verifyRefreshPayload(refreshToken?: string) {
    if (!refreshToken) throw new UnauthorizedException('Unauthorized');
    try {
      return await this.jwtService.verifyAsync<{ sub: string }>(refreshToken, {
        secret: this.configService.get<string>('REFRESH_TOKEN_KEY'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }
}
