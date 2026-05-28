import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import type { Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: '/doctor-updates',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class DoctorUpdatesGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(DoctorUpdatesGateway.name);

  @WebSocketServer()
  server!: Server;

  handleConnection(client: Socket) {
    const doctorId =
      this.readHandshakeValue(client, 'doctorId') ??
      this.readHandshakeValue(client, 'doctor_id');
    if (doctorId) {
      void client.join(this.roomForDoctor(doctorId));
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.debug(`doctor-updates disconnect socket=${client.id}`);
  }

  @SubscribeMessage('doctor:subscribe')
  handleDoctorSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { doctorId?: string; doctor_id?: string } | undefined,
  ) {
    const doctorId = body?.doctorId ?? body?.doctor_id;
    if (!doctorId) return { ok: false };
    void client.join(this.roomForDoctor(doctorId));
    return { ok: true };
  }

  emitToDoctor(doctorId: string, event: string, payload: unknown) {
    this.server.to(this.roomForDoctor(doctorId)).emit(event, payload);
  }

  emitDoctorPatientsChanged(
    doctorId: string,
    payload: {
      doctorId: string;
      reason:
        | 'patient_created'
        | 'patient_status_updated'
        | 'patient_updated'
        | 'queue_updated';
      responseId?: string;
      at: string;
    },
  ) {
    this.emitToDoctor(doctorId, 'doctor:patients_changed', payload);
  }

  private roomForDoctor(doctorId: string) {
    return `doctor:${doctorId}`;
  }

  private readHandshakeValue(client: Socket, key: string): string | null {
    const fromAuth = client.handshake.auth?.[key];
    if (typeof fromAuth === 'string' && fromAuth.trim().length > 0) {
      return fromAuth.trim();
    }
    const fromQuery = client.handshake.query?.[key];
    if (typeof fromQuery === 'string' && fromQuery.trim().length > 0) {
      return fromQuery.trim();
    }
    return null;
  }
}
