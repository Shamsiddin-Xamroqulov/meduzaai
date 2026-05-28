import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Inject, forwardRef } from '@nestjs/common';
import type { Server, Socket } from 'socket.io';
import { PrismaService } from '../../../providers/prisma/prisma.service';
import type { AuthRole, AuthUserContext } from '../../common/auth/auth-user-context';
import { DepartmentChatService } from './department-chat.service';

type AccessPayload = { sub: string };

@WebSocketGateway({
  namespace: '/department-chat',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class DepartmentChatGateway implements OnGatewayConnection {
  private readonly logger = new Logger(DepartmentChatGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => DepartmentChatService))
    private readonly departmentChatService: DepartmentChatService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const user = await this.authenticateSocket(client);
      client.data.user = user;
    } catch (e) {
      this.logger.warn(`department-chat connect rejected: ${(e as Error).message}`);
      client.disconnect(true);
    }
  }

  @SubscribeMessage('join')
  async handleJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { departmentId?: string } | undefined,
  ) {
    const user = client.data.user as AuthUserContext | undefined;
    if (!user) return { ok: false, error: 'unauthorized' };
    const departmentId = body?.departmentId?.trim();
    if (!departmentId) return { ok: false, error: 'departmentId_required' };
    await this.departmentChatService.assertCanAccessDepartment(user, departmentId);
    await client.join(this.roomForDepartment(departmentId));
    return { ok: true };
  }

  emitNewMessage(departmentId: string, payload: unknown) {
    this.server.to(this.roomForDepartment(departmentId)).emit('department_chat:message', payload);
  }

  roomForDepartment(departmentId: string) {
    return `department:${departmentId}`;
  }

  private async authenticateSocket(client: Socket): Promise<AuthUserContext> {
    const token =
      (typeof client.handshake.auth?.token === 'string' && client.handshake.auth.token) ||
      (typeof client.handshake.query?.token === 'string' && String(client.handshake.query.token)) ||
      null;
    if (!token?.trim()) {
      throw new UnauthorizedException('Token required');
    }
    let payload: AccessPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessPayload>(token.trim(), {
        secret: this.configService.get<string>('ACCESS_TOKEN_KEY'),
      });
    } catch {
      throw new UnauthorizedException('Invalid token');
    }
    const user = await this.prisma.users.findUnique({
      where: { id: payload.sub },
      include: { admins: true, doctors: true },
    });
    if (!user) throw new UnauthorizedException('User not found');
    const role: AuthRole =
      user.role === 'doctor'
        ? 'DOCTOR'
        : user.admins[0]?.is_super
          ? 'SUPER_ADMIN'
          : 'HOSPITAL_ADMIN';
    return {
      userId: user.id,
      role,
      hospitalId: user.doctors[0]?.hospital_id ?? user.admins[0]?.hospital_id ?? null,
    };
  }
}
