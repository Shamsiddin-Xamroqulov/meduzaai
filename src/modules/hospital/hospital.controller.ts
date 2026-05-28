import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { HospitalService } from './hospital.service';
import { CreateHospitalDto } from './dto/create-hospital.dto';
import { UpdateHospitalDto } from './dto/update-hospital.dto';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { Roles } from '../../common/auth/roles.decorator';
import type { AuthUserContext } from '../../common/auth/auth-user-context';
import { AuditService } from '../audit/audit.service';

import { ApiTags, ApiOperation, ApiResponse, ApiParam, ApiBody } from '@nestjs/swagger';

@ApiTags('Hospitals')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
@Controller('hospitals')
export class HospitalController {
  constructor(
    private readonly hospitalService: HospitalService,
    private readonly auditService: AuditService,
  ) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create hospital' })
  @ApiBody({ type: CreateHospitalDto })
  @ApiResponse({ status: 201, description: 'Hospital created successfully' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  async create(@Body() dto: CreateHospitalDto, @Req() req: Request & { user?: AuthUserContext }) {
    const created = await this.hospitalService.create(dto);
    await this.auditService.recordFromRequest(req, {
      action: 'CREATE',
      resource: 'HOSPITAL',
      description: `Kasalxona yaratildi: ${created.name} (id=${created.id})`,
      hospitalId: created.id,
    });
    return created;
  }

  @Get()
  @HttpCode(200)
  @ApiOperation({ summary: 'Get all hospitals' })
  @ApiResponse({ status: 200, description: 'List of hospitals' })
  findAll(@Req() req: Request) {
    return this.hospitalService.findAll(req);
  }

  @Get(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get hospital by id' })
  @ApiParam({
    name: 'id',
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Hospital UUID',
  })
  @ApiResponse({ status: 200, description: 'Hospital found' })
  @ApiResponse({ status: 404, description: 'Hospital not found' })
  findOne(@Param('id') id: string, @Req() req: Request) {
    return this.hospitalService.findOne(id, req);
  }

  @Patch(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Update hospital' })
  @ApiParam({
    name: 'id',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiBody({ type: UpdateHospitalDto })
  @ApiResponse({ status: 200, description: 'Hospital updated successfully' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateHospitalDto,
    @Req() req: Request & { user?: AuthUserContext },
  ) {
    const updated = await this.hospitalService.update(id, dto);
    await this.auditService.recordFromRequest(req, {
      action: 'UPDATE',
      resource: 'HOSPITAL',
      description: `Kasalxona yangilandi: id=${id}`,
      hospitalId: id,
      new_data: dto as unknown as Record<string, unknown>,
    });
    return updated;
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete hospital' })
  @ApiParam({
    name: 'id',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({ status: 204, description: 'Hospital deleted successfully' })
  async remove(@Param('id') id: string, @Req() req: Request & { user?: AuthUserContext }) {
    await this.auditService.recordFromRequest(req, {
      action: 'DELETE',
      resource: 'HOSPITAL',
      description: `Kasalxona o'chirilmoqda: id=${id}`,
      hospitalId: id,
    });
    return this.hospitalService.remove(id);
  }
}