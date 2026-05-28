import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { PatientResponseService } from './patient_response.service';

type ChatMessagePayload = {
  role: 'patient' | 'assistant' | 'system';
  text: string;
  messageType?: string;
  questionKey?: string;
  answerValue?: string;
  language?: string;
  metadata?: Record<string, unknown>;
};

type SubmitCheckinDto = {
  phone: string;
  doctorId: string;
  checkinToken?: string;
  answers: Record<string, string | string[]>;
  aiSummary?: string;
  patientResponseId?: string;
  patientLanguage?: string;
  doctorLanguage?: string;
  chatMessages?: ChatMessagePayload[];
};

type CheckinAiPreviewDto = {
  doctorId: string;
  checkinToken?: string;
  message?: string;
  answers: Record<string, string | string[]>;
  patientLanguage?: string;
  doctorLanguage?: string;
  visitId?: string;
  patientResponseId?: string;
  messageType?: string;
  questionKey?: string;
  answerValue?: string;
};

type CheckinSessionStartDto = {
  phone: string;
  doctorId: string;
  checkinToken?: string;
  patientLanguage?: string;
  doctorLanguage?: string;
};

type CheckinDraftDto = {
  phone: string;
  doctorId: string;
  answers: Record<string, string | string[]>;
  currentStep: number;
  currentQuestionId?: string | null;
  answersCount: number;
  updatedAt: string;
};

type CheckinTelegramLinkDto = {
  checkinId: string;
  doctorId: string;
  phone: string;
};

@Controller('checkin')
export class CheckinController {
  constructor(
    private readonly patientResponseService: PatientResponseService,
  ) {}

  @Get('questions/:doctorId')
  @HttpCode(200)
  questions(@Param('doctorId') doctorId: string) {
    return this.patientResponseService.getQuestionsForDoctor(doctorId);
  }

  @Get('doctor/:doctorId')
  @HttpCode(200)
  doctor(@Param('doctorId') doctorId: string) {
    return this.patientResponseService.getDoctorPublicProfile(doctorId);
  }

  @Post('submissions')
  @HttpCode(201)
  submit(@Body() body: SubmitCheckinDto) {
    return this.patientResponseService.submitCheckin(body);
  }

  /**
   * Deprecated for live patient chat (use `/api/ai-intake/*`). Still callable
   * only when `patientResponseId` is omitted (legacy / tooling).
   */
  @Post('ai-preview')
  @HttpCode(200)
  aiPreview(@Body() body: CheckinAiPreviewDto) {
    return this.patientResponseService.generateCheckinAiPreview(body);
  }

  @Post('session/start')
  @HttpCode(200)
  startSession(@Body() body: CheckinSessionStartDto) {
    return this.patientResponseService.createCheckinSession(body);
  }

  @Post('telegram-link')
  @HttpCode(200)
  telegramLink(@Body() body: CheckinTelegramLinkDto) {
    return this.patientResponseService.createTelegramLink(body);
  }

  @Get('drafts/:phone')
  @HttpCode(200)
  getDraft(@Param('phone') phone: string) {
    return this.patientResponseService.getCheckinDraft(phone);
  }

  @Put('drafts')
  @HttpCode(200)
  saveDraft(@Body() body: CheckinDraftDto) {
    return this.patientResponseService.saveCheckinDraft(body);
  }

  @Delete('drafts/:phone')
  @HttpCode(204)
  clearDraft(@Param('phone') phone: string) {
    this.patientResponseService.clearCheckinDraft(phone);
  }
}
