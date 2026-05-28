import { Global, Module } from '@nestjs/common';
import { DoctorUpdatesGateway } from './doctor-updates.gateway';
import { RealtimeService } from './realtime.service';

@Global()
@Module({
  providers: [DoctorUpdatesGateway, RealtimeService],
  exports: [RealtimeService],
})
export class RealtimeModule {}
