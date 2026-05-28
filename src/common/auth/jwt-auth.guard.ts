import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../../../providers/prisma/prisma.service';
import type { AuthRole, AuthUserContext } from './auth-user-context';

type AccessPayload = { sub: string };
type RequestWithUser = Request & { user?: AuthUserContext };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prismaService: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const payload = await this.resolvePayload(request);
    const user = await this.prismaService.users.findUnique({
      where: { id: payload.sub },
      include: { admins: true, doctors: true },
    });
    if (!user) throw new UnauthorizedException('Unauthorized');

    const role: AuthRole =
      user.role === 'doctor'
        ? 'DOCTOR'
        : user.admins[0]?.is_super
          ? 'SUPER_ADMIN'
          : 'HOSPITAL_ADMIN';

    request.user = {
      userId: user.id,
      role,
      hospitalId: user.doctors[0]?.hospital_id ?? user.admins[0]?.hospital_id ?? null,
    };
    return true;
  }

  private async resolvePayload(request: Request): Promise<AccessPayload> {
    const accessToken = this.extractAccessToken(request);
    if (accessToken) {
      try {
        return await this.jwtService.verifyAsync<AccessPayload>(accessToken, {
          secret: this.configService.get<string>('ACCESS_TOKEN_KEY'),
        });
      } catch {
        // fallback to refresh token
      }
    }

    const refreshToken = request.cookies?.refresh_token as string | undefined;
    if (!refreshToken) throw new UnauthorizedException('Unauthorized');
    try {
      return await this.jwtService.verifyAsync<AccessPayload>(refreshToken, {
        secret: this.configService.get<string>('REFRESH_TOKEN_KEY'),
      });
    } catch {
      throw new UnauthorizedException('Unauthorized');
    }
  }

  private extractAccessToken(request: Request): string | null {
    const header = request.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) return null;
    return header.slice(7);
  }
}
