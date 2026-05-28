import { Controller, Get, Post, Body, Patch, Param, Delete, HttpCode, UseGuards, Req } from '@nestjs/common';
import { DoctorService } from './doctor.service';
import { CreateDoctorDto } from './dto/create-doctor.dto';
import { UpdateDoctorDto } from './dto/update-doctor.dto';
import { UpdateDoctorAvatarDto } from './dto/update-doctor-avatar.dto';
import { UpdateMyPatientStatusDto } from './dto/update-my-patient-status.dto';
import { UpdateDoctorIntakePromptDto } from './dto/update-doctor-intake-prompt.dto';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { Roles } from '../../common/auth/roles.decorator';
import type { Request } from 'express';
import type { AuthUserContext } from '../../common/auth/auth-user-context';

import { ApiTags, ApiOperation, ApiResponse, ApiParam, ApiBody } from '@nestjs/swagger';
import { AuditService } from '../audit/audit.service';

@ApiTags('Doctors')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
@Controller('doctors')
export class DoctorController {
  constructor(
    private readonly doctorService: DoctorService,
    private readonly auditService: AuditService,
  ) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create doctor' })
  @ApiBody({ type: CreateDoctorDto })
  @ApiResponse({ status: 201, description: 'Doctor created successfully' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  async create(@Body() dto: CreateDoctorDto, @Req() req: Request & { user?: AuthUserContext }) {
    const result = await this.doctorService.create(dto);
    void this.auditService.recordFromRequest(req, {
      action: 'CREATE',
      resource: 'DOCTOR',
      description: `Shifokor yaratildi: id=${result.id}, user_id=${result.user_id}`,
      hospitalId: result.hospital_id,
    });
    return result;
  }

  @Get()
  @HttpCode(200)
  @ApiOperation({ summary: 'Get all doctors' })
  @ApiResponse({ status: 200, description: 'List of doctors' })
  findAll() {
    return this.doctorService.findAll();
  }

  @Get('me/patients')
  @Roles('DOCTOR')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get current doctor patients' })
  @ApiResponse({ status: 200, description: 'List of doctor patients' })
  findMyPatients(@Req() req: Request & { user?: AuthUserContext }) {
    return this.doctorService.findMyPatients(req.user!.userId);
  }

  @Get('me/patients/:responseId')
  @Roles('DOCTOR')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Get a single patient response with structured AI summary and chat transcript',
  })
  @ApiParam({ name: 'responseId', description: 'PatientResponse UUID' })
  @ApiResponse({ status: 200, description: 'Patient response detail' })
  @ApiResponse({ status: 404, description: 'Patient response not found' })
  findMyPatientById(
    @Req() req: Request & { user?: AuthUserContext },
    @Param('responseId') responseId: string,
  ) {
    return this.doctorService.findMyPatientById(req.user!.userId, responseId);
  }

  @Get('me')
  @Roles('DOCTOR')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get current doctor profile (by JWT user_id)' })
  @ApiResponse({ status: 200, description: 'Doctor profile' })
  @ApiResponse({ status: 404, description: 'Doctor not found' })
  findMe(@Req() req: Request & { user?: AuthUserContext }) {
    return this.doctorService.findProfileByUserId(req.user!.userId);
  }

  @Get('me/analytics')
  @Roles('DOCTOR')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get current doctor analytics rows' })
  @ApiResponse({ status: 200, description: 'Doctor analytics list' })
  findMyAnalytics(@Req() req: Request & { user?: AuthUserContext }) {
    return this.doctorService.findMyAnalytics(req.user!.userId);
  }

  @Patch('me/patients/:responseId')
  @Roles('DOCTOR')
  @HttpCode(200)
  @ApiOperation({ summary: 'Update current doctor patient workflow status' })
  @ApiBody({ type: UpdateMyPatientStatusDto })
  async updateMyPatientStatus(
    @Req() req: Request & { user?: AuthUserContext },
    @Param('responseId') responseId: string,
    @Body() dto: UpdateMyPatientStatusDto,
  ) {
    const result = await this.doctorService.updateMyPatientStatus(req.user!.userId, responseId, dto);
    void this.auditService.recordFromRequest(req, {
      action: 'UPDATE',
      resource: 'PATIENT_WORKFLOW',
      description: `Bemor navbati yangilandi: responseId=${responseId}, status=${dto.status}`,
      hospitalId: result.hospitalId,
      new_data: { ...dto } as Record<string, unknown>,
    });
    return result;
  }

  @Get('me/ai-intake-prompt')
  @Roles('DOCTOR')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get current doctor personal AI intake prompt' })
  findMyAiIntakePrompt(@Req() req: Request & { user?: AuthUserContext }) {
    return this.doctorService.getMyIntakePrompt(req.user!.userId);
  }

  @Patch('me/ai-intake-prompt')
  @Roles('DOCTOR')
  @HttpCode(200)
  @ApiOperation({ summary: 'Update current doctor personal AI intake prompt' })
  @ApiBody({ type: UpdateDoctorIntakePromptDto })
  async updateMyAiIntakePrompt(
    @Req() req: Request & { user?: AuthUserContext },
    @Body() dto: UpdateDoctorIntakePromptDto,
  ) {
    const result = await this.doctorService.updateMyIntakePrompt(
      req.user!.userId,
      dto.ai_intake_prompt ?? null,
    );
    void this.auditService.recordFromRequest(req, {
      action: 'UPDATE',
      resource: 'DOCTOR_AI_INTAKE_PROMPT',
      description: `Shifokor AI intake prompti yangilandi: doctor_id=${result.id}`,
    });
    return result;
  }

  @Patch('me/avatar')
  @Roles('DOCTOR')
  @HttpCode(200)
  @ApiOperation({ summary: 'Update current doctor avatar' })
  @ApiBody({ type: UpdateDoctorAvatarDto })
  @ApiResponse({ status: 200, description: 'Doctor avatar updated successfully' })
  async updateAvatar(
    @Req() req: Request & { user?: AuthUserContext },
    @Body() dto: UpdateDoctorAvatarDto,
  ) {
    const profile = await this.doctorService.findProfileByUserId(req.user!.userId);
    const result = await this.doctorService.updateAvatarByUserId(req.user!.userId, dto.avatar_url);
    void this.auditService.recordFromRequest(req, {
      action: 'UPDATE',
      resource: 'DOCTOR_AVATAR',
      description: `Shifokor avatari yangilandi: doctor_id=${result.id}`,
      hospitalId: profile.hospital_id,
    });
    return result;
  }

  @Patch(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Update doctor' })
  @ApiParam({
    name: 'id',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiBody({ type: UpdateDoctorDto })
  @ApiResponse({ status: 200, description: 'Doctor updated successfully' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateDoctorDto,
    @Req() req: Request & { user?: AuthUserContext },
  ) {
    const updated = await this.doctorService.update(id, dto);
    void this.auditService.recordFromRequest(req, {
      action: 'UPDATE',
      resource: 'DOCTOR',
      description: `Shifokor ma'lumoti yangilandi: id=${id}`,
      hospitalId: updated.hospital_id,
      new_data: dto as unknown as Record<string, unknown>,
    });
    return updated;
  }

  @Get(':id/patients')
  @HttpCode(200)
  @ApiOperation({ summary: 'List patient responses for a doctor (admin)' })
  @ApiParam({ name: 'id', description: 'Doctor UUID' })
  @ApiResponse({ status: 200, description: 'Patient response rows' })
  findDoctorPatientsForStaff(
    @Param('id') id: string,
    @Req() req: Request & { user?: AuthUserContext },
  ) {
    return this.doctorService.findPatientsForDoctorAsStaff(id, req.user!);
  }

  @Get(':id/analytics')
  @HttpCode(200)
  @ApiOperation({ summary: 'Per-day analytics for a doctor (admin)' })
  @ApiParam({ name: 'id', description: 'Doctor UUID' })
  @ApiResponse({ status: 200, description: 'Daily analytics rows' })
  findDoctorAnalyticsForStaff(
    @Param('id') id: string,
    @Req() req: Request & { user?: AuthUserContext },
  ) {
    return this.doctorService.findAnalyticsForDoctorAsStaff(id, req.user!);
  }

  @Get(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get doctor by id' })
  @ApiParam({
    name: 'id',
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Doctor UUID',
  })
  @ApiResponse({ status: 200, description: 'Doctor found' })
  @ApiResponse({ status: 404, description: 'Doctor not found' })
  findOne(@Param('id') id: string) {
    return this.doctorService.findOne(id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete doctor' })
  @ApiParam({
    name: 'id',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({ status: 204, description: 'Doctor deleted successfully' })
  async remove(@Param('id') id: string, @Req() req: Request & { user?: AuthUserContext }) {
    const existing = await this.doctorService.findOne(id);
    await this.doctorService.remove(id);
    void this.auditService.recordFromRequest(req, {
      action: 'DELETE',
      resource: 'DOCTOR',
      description: `Shifokor o'chirildi: id=${id}`,
      hospitalId: existing.hospital_id,
    });
  }
}