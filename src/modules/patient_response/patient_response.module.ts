import { Module } from '@nestjs/common';
import { PatientResponseService } from './patient_response.service';
import { PatientResponseController } from './patient_response.controller';
import { CheckinController } from './checkin.controller';
import { PrismaService } from 'providers/prisma/prisma.service';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { TelegramModule } from '../telegram/telegram.module';

@Module({
  imports: [TelegramModule, JwtModule.register({})],
  controllers: [PatientResponseController, CheckinController],
  providers: [PatientResponseService, PrismaService, JwtAuthGuard, RolesGuard],
})
export class PatientResponseModule {}
