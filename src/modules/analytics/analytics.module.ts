import { Module } from '@nestjs/common';
import { PrismaModule } from 'providers/prisma/prisma.module';
import { AnalyticsService } from './analytics.service';
import { AnalyticsController } from './analytics.controller';
import { HospitalAdminAnalyticsController } from './hospital-admin-analytics.controller';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';

@Module({
  imports: [PrismaModule, JwtModule.register({})],
  providers: [AnalyticsService, JwtAuthGuard, RolesGuard],
  controllers: [AnalyticsController, HospitalAdminAnalyticsController],
})
export class AnalyticsModule {}
