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
  UseGuards,
  Req,
} from '@nestjs/common';

import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
  ApiBearerAuth,
} from '@nestjs/swagger';

import { PatientResponseService } from './patient_response.service';
import { CreatePatientResponseDto } from './dto/create-patient_response.dto';
import { UpdatePatientResponseDto } from './dto/update-patient_response.dto';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { Roles } from '../../common/auth/roles.decorator';
import type { Request } from 'express';
import type { AuthUserContext } from '../../common/auth/auth-user-context';

@ApiTags('Patient Responses')
@ApiBearerAuth()
@Controller('patient-response')
export class PatientResponseController {
  constructor(
    private readonly patientResponseService: PatientResponseService,
  ) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create new Patient response' })
  @ApiBody({ type: CreatePatientResponseDto })
  @ApiResponse({
    status: 201,
    description: 'Patient response created successfully',
  })
  @ApiResponse({
    status: 400,
    description: 'Validation error',
  })
  @ApiResponse({
    status: 404,
    description: 'Doctor, hospital, questionnaire or patient not found',
  })
  @ApiResponse({
    status: 409,
    description: 'Patient response already exists',
  })
  create(@Body() dto: CreatePatientResponseDto) {
    return this.patientResponseService.create(dto);
  }

  @Get()
  @HttpCode(200)
  @ApiOperation({ summary: 'Get all Patient Responses' })
  @ApiResponse({
    status: 200,
    description: 'List of Patient Responses',
  })
  findAll() {
    return this.patientResponseService.findAll();
  }

  @Get(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get Patient response by ID' })
  @ApiParam({
    name: 'id',
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Patient response UUID',
  })
  @ApiResponse({
    status: 200,
    description: 'Patient response found',
  })
  @ApiResponse({
    status: 404,
    description: 'Patient response not found',
  })
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.patientResponseService.findOne(id);
  }

  @Patch(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Update Patient response by ID' })
  @ApiParam({
    name: 'id',
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Patient response UUID',
  })
  @ApiBody({ type: UpdatePatientResponseDto })
  @ApiResponse({
    status: 200,
    description: 'Patient response updated successfully',
  })
  @ApiResponse({
    status: 400,
    description: 'Validation error',
  })
  @ApiResponse({
    status: 404,
    description: 'Patient response not found',
  })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePatientResponseDto,
  ) {
    return this.patientResponseService.update(id, dto);
  }

  @Patch(':id/ai-analysis')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('DOCTOR', 'HOSPITAL_ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Update AI analysis for Patient response' })
  @ApiParam({
    name: 'id',
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Patient response UUID',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['ai_analysis'],
      properties: {
        ai_analysis: {
          type: 'string',
          example: 'AI xulosa: simptomlar o‘rtacha xavf guruhida.',
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'AI analysis updated successfully',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden',
  })
  async updateAiAnalysis(
    @Req() req: Request & { user?: AuthUserContext },
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ ai_analysis: string }> {
    return this.patientResponseService.generateAiAnalysis(id);
  }

  @Patch(':id/ai-analysis/save')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('DOCTOR', 'HOSPITAL_ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Save AI analysis manually for Patient response' })
  @ApiParam({
    name: 'id',
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Patient response UUID',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['ai_analysis'],
      properties: {
        ai_analysis: {
          type: 'string',
          example: 'AI xulosa: simptomlar o‘rtacha xavf guruhida.',
        },
      },
    },
  })
  saveAiAnalysis(
    @Req() req: Request & { user?: AuthUserContext },
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body('ai_analysis') aiAnalysis: string,
  ) {
    return this.patientResponseService.updateAiAnalysisByActor(
      req.user!,
      id,
      aiAnalysis,
    );
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete Patient response by ID' })
  @ApiParam({
    name: 'id',
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Patient response UUID',
  })
  @ApiResponse({
    status: 204,
    description: 'Patient response deleted successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Patient response not found',
  })
  async remove(@Param('id', new ParseUUIDPipe()) id: string) {
    await this.patientResponseService.remove(id);
  }
}
