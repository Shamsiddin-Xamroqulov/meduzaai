import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpCode,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiTags,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiBody,
} from '@nestjs/swagger';
import { AuditService } from './audit.service';
import { CreateAuditDto } from './dto/create-audit.dto';
import { UpdateAuditDto } from './dto/update-audit.dto';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { resolveClientIp } from '../../common/http/client-ip';

@ApiTags('Audit Logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create audit log' })
  @ApiBody({ type: CreateAuditDto })
  @ApiResponse({ status: 201, description: 'Audit log created' })
  create(@Req() req: Request, @Body() dto: CreateAuditDto) {
    return this.auditService.create({
      ...dto,
      ip_address: resolveClientIp(req),
    });
  }

  @Get()
  @HttpCode(200)
  @ApiOperation({ summary: 'Get all audit logs' })
  findAll(
    @Query('userId') userId?: string,
    @Query('role') role?: string,
    @Query('action') action?: string,
    @Query('status') status?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.auditService.findAll({
      userId,
      role,
      action,
      status,
      dateFrom,
      dateTo,
    });
  }

  @Get(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get audit log by UUID' })
  @ApiParam({
    name: 'id',
    example: 'a3f1c9b2-7c4d-4c8a-9c5e-123456789abc',
  })
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.auditService.findOne(id);
  }

  @Patch(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Update audit log' })
  @ApiParam({
    name: 'id',
    example: 'a3f1c9b2-7c4d-4c8a-9c5e-123456789abc',
  })
  @ApiBody({ type: UpdateAuditDto })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAuditDto,
  ) {
    return this.auditService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete audit log' })
  @ApiParam({
    name: 'id',
    example: 'a3f1c9b2-7c4d-4c8a-9c5e-123456789abc',
  })
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.auditService.remove(id);
  }
}