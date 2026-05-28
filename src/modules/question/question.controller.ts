import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpCode,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';

import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
} from '@nestjs/swagger';

import { QuestionService } from './question.service';
import { CreateTemplateQuestionDto, CreateScopedQuestionDto } from './dto/create-scoped-question.dto';
import { UpdateScopedQuestionDto } from './dto/update-scoped-question.dto';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { Roles } from '../../common/auth/roles.decorator';
import type { AuthUserContext } from '../../common/auth/auth-user-context';

type RequestWithUser = Request & { user: AuthUserContext };

@ApiTags('Questions')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('questions')
export class QuestionController {
  constructor(private readonly questionService: QuestionService) {}

  @Post('templates')
  @HttpCode(201)
  @Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
  @ApiOperation({ summary: 'Create template question' })
  @ApiBody({ type: CreateTemplateQuestionDto })
  createTemplate(@Req() req: RequestWithUser, @Body() dto: CreateTemplateQuestionDto) {
    return this.questionService.createTemplateQuestion(req.user, dto);
  }

  @Post()
  @HttpCode(201)
  @Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
  @ApiOperation({ summary: 'Create template question (compat)' })
  @ApiBody({ type: CreateTemplateQuestionDto })
  createTemplateCompat(
    @Req() req: RequestWithUser,
    @Body() dto: CreateTemplateQuestionDto,
  ) {
    return this.questionService.createTemplateQuestion(req.user, dto);
  }

  @Get('templates')
  @HttpCode(200)
  @Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
  @ApiOperation({ summary: 'Get template questions' })
  findTemplates(
    @Req() req: RequestWithUser,
    @Query('department_id') departmentId?: string,
  ) {
    return this.questionService.findTemplateQuestions(req.user, departmentId);
  }

  @Get()
  @HttpCode(200)
  @Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
  @ApiOperation({ summary: 'Get template questions (compat)' })
  findTemplatesCompat(
    @Req() req: RequestWithUser,
    @Query('department_id') departmentId?: string,
  ) {
    return this.questionService.findTemplateQuestions(req.user, departmentId);
  }

  @Patch('templates/:id')
  @HttpCode(200)
  @Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
  @ApiOperation({ summary: 'Update template question by ID' })
  @ApiParam({
    name: 'id',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiBody({ type: UpdateScopedQuestionDto })
  updateTemplate(
    @Req() req: RequestWithUser,
    @Param('id') id: string,
    @Body() dto: UpdateScopedQuestionDto,
  ) {
    return this.questionService.updateTemplateQuestion(req.user, id, dto);
  }

  @Patch(':id')
  @HttpCode(200)
  @Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
  @ApiOperation({ summary: 'Update template question by ID (compat)' })
  @ApiBody({ type: UpdateScopedQuestionDto })
  updateTemplateCompat(
    @Req() req: RequestWithUser,
    @Param('id') id: string,
    @Body() dto: UpdateScopedQuestionDto,
  ) {
    return this.questionService.updateTemplateQuestion(req.user, id, dto);
  }

  @Delete('templates/:id')
  @HttpCode(204)
  @Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
  @ApiOperation({ summary: 'Delete template question by ID' })
  @ApiParam({
    name: 'id',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  async removeTemplate(@Req() req: RequestWithUser, @Param('id') id: string) {
    await this.questionService.removeTemplateQuestion(req.user, id);
  }

  @Delete(':id')
  @HttpCode(204)
  @Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
  @ApiOperation({ summary: 'Delete template question by ID (compat)' })
  async removeTemplateCompat(
    @Req() req: RequestWithUser,
    @Param('id') id: string,
  ) {
    await this.questionService.removeTemplateQuestion(req.user, id);
  }

  @Get('doctor')
  @HttpCode(200)
  @Roles('DOCTOR')
  @ApiOperation({ summary: 'Get current doctor questions' })
  findDoctor(@Req() req: RequestWithUser) {
    return this.questionService.findDoctorQuestions(req.user);
  }

  @Post('doctor')
  @HttpCode(201)
  @Roles('DOCTOR')
  @ApiOperation({ summary: 'Create current doctor custom question' })
  @ApiBody({ type: CreateScopedQuestionDto })
  createDoctor(@Req() req: RequestWithUser, @Body() dto: CreateScopedQuestionDto) {
    return this.questionService.createDoctorQuestion(req.user, dto);
  }

  @Patch('doctor/:id')
  @HttpCode(200)
  @Roles('DOCTOR')
  @ApiOperation({ summary: 'Update current doctor custom question by ID' })
  @ApiBody({ type: UpdateScopedQuestionDto })
  updateDoctor(
    @Req() req: RequestWithUser,
    @Param('id') id: string,
    @Body() dto: UpdateScopedQuestionDto,
  ) {
    return this.questionService.updateDoctorQuestion(req.user, id, dto);
  }

  @Delete('doctor/:id')
  @HttpCode(204)
  @Roles('DOCTOR')
  @ApiOperation({ summary: 'Delete current doctor custom question by ID' })
  async removeDoctor(@Req() req: RequestWithUser, @Param('id') id: string) {
    await this.questionService.removeDoctorQuestion(req.user, id);
  }
}
