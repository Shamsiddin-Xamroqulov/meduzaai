import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from 'providers/prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import type { Request, Response } from 'express';
import { LogsStatus, Users } from '@prisma/client';
import { ChangePasswordDto } from './dto/change-password.dto';
import { AuditService } from '../audit/audit.service';
import { buildDoctorCheckinUrl } from '../../common/checkin/build-doctor-checkin-url';

@Injectable()
export class AuthService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}
  getLoginHistory(userId: string, req: Request) {
    return this.auditService.findRecentLoginSessionsForUser(userId, req, 20);
  }

  async login(dto: LoginDto, res: Response, req: Request) {
    const user = await this.prismaService.users.findUnique({
      where: { phone_number: dto.phone_number },
    });
    const logLoginFailure = async (description: string) => {
      let hospitalId: string | null = null;
      let role = 'UNKNOWN';
      if (user) {
        const ctx = await this.auditService.getAuthAuditContext(user.id);
        hospitalId = ctx.hospitalId;
        role = ctx.actorRole;
      } else {
        hospitalId = await this.auditService.resolveFallbackHospitalId();
      }
      await this.auditService.recordAuthEvent(req, {
        actorId: user?.id ?? '00000000-0000-4000-8000-000000000000',
        actorName: dto.phone_number,
        actorRole: role,
        hospitalId,
        action: 'LOGIN',
        resource: 'AUTH',
        description,
        status: LogsStatus.error,
      });
    };

    if (!user) {
      await logLoginFailure('Login rad etildi: foydalanuvchi topilmadi');
      throw new NotFoundException('User not found !');
    }
    const compareUserPass = await bcrypt.compare(dto.password, user!.password);
    if (!compareUserPass) {
      await logLoginFailure("Login rad etildi: noto'g'ri parol");
      throw new UnauthorizedException('Password is incorrect');
    }
    const tokens = await this.generateToken(user!);
    await this.prismaService.users.update({
      where: { id: user.id },
      data: { refresh_token: tokens.refresh_token },
    });
    this.setAccessCookie(res, tokens.access_token);
    this.setRefreshCookie(res, tokens.refresh_token);

    const ctx = await this.auditService.getAuthAuditContext(user.id);
    await this.auditService.recordAuthEvent(req, {
      actorId: user.id,
      actorName: ctx.actorName,
      actorRole: ctx.actorRole,
      hospitalId: ctx.hospitalId,
      action: 'LOGIN',
      resource: 'AUTH',
      description: 'Muvaffaqiyatli tizimga kirish',
      status: LogsStatus.success,
    });

    return {
      message: 'User successfully logged in',
      status: 200,
      accessToken: tokens.access_token,
    };
  }

  async refresh(refreshToken: string | undefined, res: Response) {
    if (!refreshToken) throw new UnauthorizedException('Refresh token is required');
    const payload = await this.verifyRefreshToken(refreshToken);
    const user = await this.prismaService.users.findUnique({
      where: { id: payload.sub },
    });
    if (!user) throw new UnauthorizedException('User not found');
    if (!user.refresh_token || user.refresh_token !== refreshToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    const tokens = await this.generateToken(user);
    await this.prismaService.users.update({
      where: { id: user.id },
      data: { refresh_token: tokens.refresh_token },
    });
    this.setAccessCookie(res, tokens.access_token);
    this.setRefreshCookie(res, tokens.refresh_token);
    return {
      message: 'Token refreshed',
      status: 200,
      accessToken: tokens.access_token,
    };
  }

  async me(
    refreshToken: string | undefined,
    accessToken?: string,
    bearerToken?: string,
  ) {
    const tokenFromHeaderOrCookie = bearerToken ?? accessToken;
    let payload: { sub: string } | null = null;

    if (refreshToken) {
      payload = await this.verifyRefreshToken(refreshToken);
    } else if (tokenFromHeaderOrCookie) {
      payload = await this.verifyAccessToken(tokenFromHeaderOrCookie);
    }

    if (!payload) throw new UnauthorizedException('Unauthorized');
    const user = await this.prismaService.users.findUnique({
      where: { id: payload.sub },
      include: {
        admins: { include: { hospital: true } },
        doctors: { include: { hospital: true, department: true } },
      },
    });
    if (!user) {
      throw new UnauthorizedException('Unauthorized');
    }
    if (refreshToken && (!user.refresh_token || user.refresh_token !== refreshToken)) {
      throw new UnauthorizedException('Unauthorized');
    }
    const admin = user.admins[0];
    const doctor = user.doctors[0];
    if (admin) {
      const isSuper = Boolean(admin.is_super);
      const displayName = admin.full_name?.trim();
      return {
        id: admin.id,
        userId: user.id,
        name: displayName || (isSuper ? 'Super Admin' : 'Hospital Admin'),
        email: '',
        role: isSuper ? 'SUPER_ADMIN' : 'HOSPITAL_ADMIN',
        hospitalId: admin.hospital_id ?? undefined,
        hospitalName: admin.hospital?.name,
        phone: user.phone_number,
        avatar: user.phone_number.slice(-2).toUpperCase(),
      };
    }
    if (doctor) {
      let doctorAvatar: string | null = null;
      try {
        const avatarRow = await this.prismaService.$queryRaw<Array<{ avatar: string | null }>>`
          SELECT "avatar"
          FROM "Doctors"
          WHERE "id" = ${doctor.id}
          LIMIT 1
        `;
        doctorAvatar = avatarRow[0]?.avatar ?? null;
      } catch {
        doctorAvatar = null;
      }
      const doctorUrl = buildDoctorCheckinUrl(
        doctor.hospital_id,
        doctor.department?.name ?? doctor.specialization,
        doctor.id,
      );
      return {
        id: doctor.id,
        userId: user.id,
        name: doctor.full_name ?? `Doctor ${doctor.id.slice(0, 6)}`,
        email: '',
        role: 'DOCTOR',
        hospitalId: doctor.hospital_id,
        hospitalName: doctor.hospital?.name,
        departmentId: doctor.department_id,
        departmentName: doctor.department?.name ?? doctor.specialization,
        phone: user.phone_number,
        avatar: doctorAvatar ?? user.phone_number.slice(-2).toUpperCase(),
        checkinUrl: doctorUrl,
      };
    }
    throw new UnauthorizedException('Profile not found');
  }

  async logout(
    refreshToken: string | undefined,
    accessToken: string | undefined,
    res: Response,
    req: Request,
  ) {
    let userId: string | null = null;
    if (refreshToken) {
      try {
        const payload = await this.verifyRefreshToken(refreshToken);
        userId = payload.sub;
      } catch {
        // ignore
      }
    } else if (accessToken) {
      try {
        const payload = await this.verifyAccessToken(accessToken);
        userId = payload.sub;
      } catch {
        // ignore
      }
    }

    if (refreshToken) {
      await this.prismaService.users.updateMany({
        where: { refresh_token: refreshToken },
        data: { refresh_token: null },
      });
    } else if (accessToken) {
      try {
        const payload = await this.verifyAccessToken(accessToken);
        await this.prismaService.users.update({
          where: { id: payload.sub },
          data: { refresh_token: null },
        });
      } catch {
        // Ignore access token verification errors on logout and still clear cookies.
      }
    }

    if (userId) {
      const ctx = await this.auditService.getAuthAuditContext(userId);
      await this.auditService.recordAuthEvent(req, {
        actorId: userId,
        actorName: ctx.actorName,
        actorRole: ctx.actorRole,
        hospitalId: ctx.hospitalId,
        action: 'LOGOUT',
        resource: 'AUTH',
        description: 'Tizimdan chiqish',
        status: LogsStatus.success,
      });
    }

    this.clearAccessCookie(res);
    this.clearRefreshCookie(res);
    return { message: 'Logged out', status: 200 };
  }

  async changePassword(
    refreshToken: string | undefined,
    dto: ChangePasswordDto,
    req: Request,
  ) {
    if (!refreshToken) throw new UnauthorizedException('Unauthorized');
    const payload = await this.verifyRefreshToken(refreshToken);
    const user = await this.prismaService.users.findUnique({
      where: { id: payload.sub },
    });
    if (!user || user.refresh_token !== refreshToken) {
      throw new UnauthorizedException('Unauthorized');
    }
    const isOldPasswordCorrect = await bcrypt.compare(dto.oldPassword, user.password);
    if (!isOldPasswordCorrect) {
      throw new UnauthorizedException('Old password is incorrect');
    }
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException('New password and confirm password do not match');
    }
    if (dto.oldPassword === dto.newPassword) {
      throw new BadRequestException('New password must be different from old password');
    }
    const hashedPassword = await bcrypt.hash(dto.newPassword, 10);
    await this.prismaService.users.update({
      where: { id: user.id },
      data: { password: hashedPassword },
    });

    const ctx = await this.auditService.getAuthAuditContext(user.id);
    await this.auditService.recordAuthEvent(req, {
      actorId: user.id,
      actorName: ctx.actorName,
      actorRole: ctx.actorRole,
      hospitalId: ctx.hospitalId,
      action: 'UPDATE',
      resource: 'AUTH_PASSWORD',
      description: "Parol o'zgartirildi",
      status: LogsStatus.success,
    });

    return { message: 'Password changed successfully', status: 200 };
  }

  async generateToken(user: Users) {
    const admin = await this.prismaService.admins.findUnique({
      where: { user_id: user.id },
    });
    const isAdmin = Boolean(admin);
    const payload = {
      sub: user.id,
      role: isAdmin ? 'admin' : 'doctor',
      is_super: admin?.is_super ?? false,
    };
    const [access_token, refresh_token] = await Promise.all([
      this.jwtService.sign(payload, {
        secret: this.configService.get<string>('ACCESS_TOKEN_KEY'),
        expiresIn: this.configService.get<string>(
          'ACCESS_TOKEN_KEY_TIME',
        ) as any,
      }),
      this.jwtService.sign(payload, {
        secret: this.configService.get<string>('REFRESH_TOKEN_KEY'),
        expiresIn: this.configService.get<string>('REFRESH_TOKEN_TIME') as any,
      }),
    ]);
    return { access_token, refresh_token };
  }

  private async verifyRefreshToken(refreshToken: string) {
    try {
      return await this.jwtService.verifyAsync<{ sub: string }>(refreshToken, {
        secret: this.configService.get<string>('REFRESH_TOKEN_KEY'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  private async verifyAccessToken(accessToken: string) {
    try {
      return await this.jwtService.verifyAsync<{ sub: string }>(accessToken, {
        secret: this.configService.get<string>('ACCESS_TOKEN_KEY'),
      });
    } catch {
      throw new UnauthorizedException('Invalid access token');
    }
  }

  private setAccessCookie(res: Response, accessToken: string) {
    res.cookie('access_token', accessToken, {
      httpOnly: true,
      maxAge: 15 * 60 * 1000,
      secure: false,
      sameSite: 'lax',
    });
  }

  private setRefreshCookie(res: Response, refreshToken: string) {
    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      maxAge: Number(this.configService.get<number>('REFRESH_TIME_MS')),
      secure: false,
      sameSite: 'lax',
    });
  }

  private clearRefreshCookie(res: Response) {
    res.clearCookie('refresh_token', {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
    });
  }

  private clearAccessCookie(res: Response) {
    res.clearCookie('access_token', {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
    });
  }
}
