import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from 'providers/prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

type PeriodPoint = {
  date: string;
  patients: number;
  appointments: number;
  completed: number;
};

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async getDashboard(req: Request) {
    const scope = await this.resolveScope(req);
    const responseWhere = scope.isSuperAdmin
      ? undefined
      : { hospital_id: scope.hospitalId ?? undefined };
    const doctorWhere = scope.isSuperAdmin
      ? undefined
      : { hospital_id: scope.hospitalId ?? undefined };
    const hospitalWhere = scope.isSuperAdmin
      ? undefined
      : { id: scope.hospitalId ?? undefined };

    const [responses, doctors, hospitals] = await Promise.all([
      this.prismaService.patientResponse.findMany({
        where: responseWhere,
        select: {
          created_at: true,
          doctor_id: true,
          hospital_id: true,
          workflow_payload: true,
        },
      }),
      this.prismaService.doctors.findMany({
        where: doctorWhere,
        select: {
          id: true,
          full_name: true,
          specialization: true,
          users: { select: { phone_number: true } },
        },
      }),
      this.prismaService.hospitals.findMany({
        where: hospitalWhere,
        select: { id: true, name: true, address: true },
      }),
    ]);

    const daily = this.buildDailyPoints(responses);
    const weekly = this.buildWeeklyPoints(responses);
    const monthly = this.buildMonthlyPoints(responses);

    const doctorPerformance = doctors.map((doctor) => {
      const doctorResponses = responses.filter((item) => item.doctor_id === doctor.id);
      const patients = doctorResponses.length;
      const completed = doctorResponses.filter((item) => Boolean(item.workflow_payload)).length;
      const ratingBase = patients === 0 ? 4.2 : Math.min(5, 4 + completed / Math.max(1, patients));
      return {
        doctorId: doctor.id,
        name: doctor.full_name ?? `Doctor ${doctor.users.phone_number.slice(-4)}`,
        patients,
        rating: Number(ratingBase.toFixed(1)),
        specialty: doctor.specialization,
      };
    });

    const hospitalCounts = new Map<string, number>();
    for (const response of responses) {
      hospitalCounts.set(
        response.hospital_id,
        (hospitalCounts.get(response.hospital_id) ?? 0) + 1,
      );
    }

    const maxPatients = Math.max(
      1,
      ...hospitals.map((hospital) => hospitalCounts.get(hospital.id) ?? 0),
    );

    const topHospitals = hospitals
      .map((hospital) => ({
        name: hospital.name,
        patients: hospitalCounts.get(hospital.id) ?? 0,
        max: maxPatients,
      }))
      .sort((a, b) => b.patients - a.patients)
      .slice(0, 6);

    const dailyBookings = daily.map((point) => ({
      date: point.date,
      successful: point.completed,
      failed: Math.max(0, point.patients - point.completed),
    }));

    const weeklyBookings = weekly.map((point) => ({
      week: point.date,
      bookings: point.patients,
    }));

    const regionTotals = new Map<string, number>();
    for (const hospital of hospitals) {
      const label = this.deriveRegionLabel(hospital.name, hospital.address);
      const count = hospitalCounts.get(hospital.id) ?? 0;
      regionTotals.set(label, (regionTotals.get(label) ?? 0) + count);
    }
    const cityStats = Array.from(regionTotals.entries())
      .map(([city, successful]) => ({ city, successful }))
      .filter((row) => row.successful > 0)
      .sort((a, b) => b.successful - a.successful)
      .slice(0, 10);

    return {
      daily,
      weekly,
      monthly,
      doctorPerformance,
      topHospitals,
      dailyBookings,
      weeklyBookings,
      cityStats,
    };
  }

  private deriveRegionLabel(hospitalName: string, address: string | null | undefined): string {
    const addr = (address ?? '').trim();
    if (addr.includes(',')) {
      const first = addr.split(',')[0].trim();
      if (first.length > 0) return first.length > 48 ? `${first.slice(0, 45)}…` : first;
    }
    const name = (hospitalName ?? '').trim();
    return name.length > 48 ? `${name.slice(0, 45)}…` : name;
  }

  async getPeakHours(req: Request) {
    const scope = await this.resolveScope(req);
    const responses = await this.prismaService.patientResponse.findMany({
      where: scope.isSuperAdmin ? undefined : { hospital_id: scope.hospitalId ?? undefined },
      select: { created_at: true },
    });
    const hourCounts = new Map<number, number>();
    for (let hour = 8; hour <= 20; hour += 1) {
      hourCounts.set(hour, 0);
    }
    for (const row of responses) {
      const hour = new Date(row.created_at).getHours();
      if (hourCounts.has(hour)) {
        hourCounts.set(hour, (hourCounts.get(hour) ?? 0) + 1);
      }
    }
    return Array.from(hourCounts.entries()).map(([hour, count]) => ({
      hour: `${String(hour).padStart(2, '0')}:00`,
      count,
    }));
  }

  private buildDailyPoints(
    responses: Array<{ created_at: Date; workflow_payload: string | null }>,
  ): PeriodPoint[] {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const now = new Date();
    const data = days.map((day, offset) => {
      const dayDate = new Date(now);
      dayDate.setDate(now.getDate() - (6 - offset));
      const dayItems = responses.filter((item) => this.isSameDay(item.created_at, dayDate));
      const patients = dayItems.length;
      return {
        date: day,
        patients,
        appointments: patients,
        completed: dayItems.filter((item) => Boolean(item.workflow_payload)).length,
      };
    });
    return data;
  }

  private buildWeeklyPoints(
    responses: Array<{ created_at: Date; workflow_payload: string | null }>,
  ): PeriodPoint[] {
    const now = new Date();
    const points: PeriodPoint[] = [];
    for (let i = 3; i >= 0; i -= 1) {
      const end = new Date(now);
      end.setDate(now.getDate() - i * 7);
      const start = new Date(end);
      start.setDate(end.getDate() - 6);
      const weekItems = responses.filter((item) =>
        this.isWithinRange(item.created_at, start, end),
      );
      const patients = weekItems.length;
      points.push({
        date: `W${4 - i}`,
        patients,
        appointments: patients,
        completed: weekItems.filter((item) => Boolean(item.workflow_payload)).length,
      });
    }
    return points;
  }

  private buildMonthlyPoints(
    responses: Array<{ created_at: Date; workflow_payload: string | null }>,
  ): PeriodPoint[] {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
    const now = new Date();
    const points: PeriodPoint[] = [];
    for (let i = 5; i >= 0; i -= 1) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthItems = responses.filter(
        (item) =>
          item.created_at.getFullYear() === date.getFullYear() &&
          item.created_at.getMonth() === date.getMonth(),
      );
      const patients = monthItems.length;
      points.push({
        date: months[5 - i],
        patients,
        appointments: patients,
        completed: monthItems.filter((item) => Boolean(item.workflow_payload)).length,
      });
    }
    return points;
  }

  private isSameDay(left: Date, right: Date) {
    return (
      left.getFullYear() === right.getFullYear() &&
      left.getMonth() === right.getMonth() &&
      left.getDate() === right.getDate()
    );
  }

  private isWithinRange(date: Date, start: Date, end: Date) {
    const value = date.getTime();
    return value >= start.getTime() && value <= end.getTime();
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
