import { Module } from '@nestjs/common';
import { HospitalController } from './hospital.controller';
import { HospitalService } from './hospital.service';
import { PrismaModule } from 'providers/prisma/prisma.module';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [PrismaModule, JwtModule.register({}), AuditModule],
  controllers: [HospitalController],
  providers: [HospitalService, JwtAuthGuard, RolesGuard],
})
export class HospitalModule {}
