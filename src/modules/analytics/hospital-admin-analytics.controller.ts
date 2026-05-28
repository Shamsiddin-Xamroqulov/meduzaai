import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { Roles } from '../../common/auth/roles.decorator';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
@Controller('hospital-admin/analytics')
export class HospitalAdminAnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('peak-hours')
  getPeakHours(@Req() req: Request) {
    return this.analyticsService.getPeakHours(req);
  }
}
