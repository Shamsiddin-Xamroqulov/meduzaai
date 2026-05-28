import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthUserContext } from '../../common/auth/auth-user-context';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { IntakeAiService } from './intake-ai.service';
import { StartIntakeAiDto } from './dto/start-intake-ai.dto';
import { IntakeAiMessageDto } from './dto/intake-ai-message.dto';

@ApiTags('Intake AI')
@Controller('ai-intake')
export class IntakeAiController {
  constructor(private readonly intakeAiService: IntakeAiService) {}

  @Post('start')
  start(@Body() dto: StartIntakeAiDto) {
    return this.intakeAiService.start(dto);
  }

  @Post('message')
  message(@Body() dto: IntakeAiMessageDto) {
    return this.intakeAiService.message(dto);
  }

  @Get(':sessionId/dashboard')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('DOCTOR')
  getDashboard(
    @Req() req: Request & { user?: AuthUserContext },
    @Param('sessionId') sessionId: string,
  ) {
    return this.intakeAiService.getDashboardForDoctor(req.user!.userId, sessionId);
  }
}
