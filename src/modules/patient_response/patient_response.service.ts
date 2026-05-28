import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHmac } from 'crypto';
import { CreatePatientResponseDto } from './dto/create-patient_response.dto';
import { UpdatePatientResponseDto } from './dto/update-patient_response.dto';
import { PrismaService } from 'providers/prisma/prisma.service';
import type { AuthUserContext } from '../../common/auth/auth-user-context';
import { TelegramService } from '../telegram/telegram.service';
import { comparePatientResponseQueueFifo } from '../../common/patient-response-queue.util';
import { RealtimeService } from '../../common/realtime/realtime.service';

@Injectable()
export class PatientResponseService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly telegramService: TelegramService,
    private readonly realtimeService: RealtimeService,
  ) {}

  private readonly checkinDraftStore = new Map<string, unknown>();
  private readonly checkinTokenTtlMs = 30 * 60 * 1000;

  private getCheckinSecret(): string {
    const secret =
      process.env.CHECKIN_TOKEN_SECRET ?? process.env.ACCESS_TOKEN_KEY;
    if (!secret?.trim()) {
      throw new BadRequestException('Server check-in token secret is not configured');
    }
    return secret;
  }

  private issueCheckinToken(doctorId: string): string {
    const issuedAt = Date.now();
    const payload = `${doctorId}.${issuedAt}`;
    const signature = createHmac('sha256', this.getCheckinSecret())
      .update(payload)
      .digest('hex');
    return `${doctorId}.${issuedAt}.${signature}`;
  }

  private parseAndValidateCheckinToken(token: string, doctorId: string) {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new BadRequestException('Invalid check-in token format');
    }
    const [tokenDoctorId, issuedAtRaw] = parts;
    if (tokenDoctorId !== doctorId) {
      throw new BadRequestException('Token doctor mismatch');
    }
    const issuedAt = Number(issuedAtRaw);
    if (!Number.isFinite(issuedAt)) {
      throw new BadRequestException('Invalid check-in token timestamp');
    }
    if (Date.now() - issuedAt > this.checkinTokenTtlMs) {
      throw new BadRequestException('Check-in token expired');
    }
  }

  async create(dto: CreatePatientResponseDto) {
    const existing = await this.prismaService.patientResponse.findFirst({
      where: {
        doctor_id: dto.doctor_id,
        hospital_id: dto.hospital_id,
        patient_id: dto.patient_id,
      },
    });
    if (existing) throw new ConflictException('Patient response already exists');
    const created = await this.prismaService.patientResponse.create({
      data: {
        doctor_id: dto.doctor_id,
        hospital_id: dto.hospital_id,
        department_id: dto.department_id,
        patient_id: dto.patient_id,
      },
    });
    return this.findOne(created.id);
  }

  async findAll() {
    return this.prismaService.patientResponse.findMany({
      orderBy: { created_at: 'desc' },
      include: { doctor: true, hospital: true, departments: true, patient: true },
    });
  }

  async findOne(id: string) {
    const row = await this.prismaService.patientResponse.findUnique({
      where: { id },
      include: { doctor: true, hospital: true, departments: true, patient: true },
    });
    if (!row) throw new NotFoundException('Patient response not found');
    return row;
  }

  async update(id: string, dto: UpdatePatientResponseDto) {
    await this.findOne(id);
    await this.prismaService.patientResponse.update({
      where: { id },
      data: {
        workflow_payload: dto.workflow_payload,
      },
    });
    return this.findOne(id);
  }

  async remove(id: string) {
    await this.findOne(id);
    await this.prismaService.answers.deleteMany({ where: { patient_response_id: id } });
    await this.prismaService.intakeMessages.deleteMany({
      where: { patient_response_id: id },
    });
    await this.prismaService.intakeFacts.deleteMany({
      where: { patient_response_id: id },
    });
    return this.prismaService.patientResponse.delete({ where: { id } });
  }

  async updateAiAnalysisByActor(
    actor: AuthUserContext,
    responseId: string,
    workflowPayload: string,
  ) {
    if (!workflowPayload?.trim()) {
      throw new BadRequestException('workflow payload is required');
    }
    const response = await this.prismaService.patientResponse.findUnique({
      where: { id: responseId },
    });
    if (!response) throw new NotFoundException('Patient response not found');
    if (actor.role === 'DOCTOR') {
      const doctor = await this.prismaService.doctors.findUnique({
        where: { user_id: actor.userId },
      });
      if (!doctor || doctor.id !== response.doctor_id) {
        throw new BadRequestException('You can update only your own Patient Responses');
      }
    }
    await this.prismaService.patientResponse.update({
      where: { id: responseId },
      data: { workflow_payload: workflowPayload.trim() },
    });
    return this.findOne(responseId);
  }

  async generateAiAnalysis(id: string): Promise<{ ai_analysis: string }> {
    const response = await this.findOne(id);
    const text = `Intake summary is prepared for response ${response.id}.`;
    await this.prismaService.patientResponse.update({
      where: { id },
      data: { intake_summary_text: text },
    });
    return { ai_analysis: text };
  }

  async getQuestionsForDoctor(doctorId: string) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { id: doctorId },
      include: { department: true },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');
    const questions = await this.prismaService.questions.findMany({
      where: { doctor_id: doctor.id, scope: 'DOCTOR' },
      orderBy: { order: 'asc' },
      include: { question_options: { orderBy: { order: 'asc' } } },
    });
    return questions.map((q) => ({
      id: q.id,
      text: q.text,
      type: q.answer_mode === 'FREE_TEXT' ? 'text' : 'yes_no',
      options:
        q.answer_mode === 'FREE_TEXT'
          ? undefined
          : q.question_options.map((o) => ({ value: o.value, label: o.text })),
      category: doctor.department?.name ?? doctor.specialization,
      required: Boolean(q.is_required),
    }));
  }

  async getDoctorPublicProfile(doctorId: string) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { id: doctorId },
      include: { department: true },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');
    return {
      id: doctor.id,
      full_name: doctor.full_name ?? `Doctor ${doctor.id.slice(0, 6)}`,
      avatar: doctor.avatar ?? '',
      department_name: doctor.department?.name ?? doctor.specialization,
      specialization: doctor.specialization,
      checkin_token: this.issueCheckinToken(doctor.id),
    };
  }

  async generateCheckinAiPreview(_: unknown) {
    throw new BadRequestException(
      'Deprecated. Use /api/ai-intake/start and /api/ai-intake/message',
    );
  }

  async createCheckinSession(input: { phone: string; doctorId: string; checkinToken?: string }) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { id: input.doctorId },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');
    if (input.checkinToken?.trim()) {
      this.parseAndValidateCheckinToken(input.checkinToken.trim(), doctor.id);
    }
    const patient = await this.prismaService.patients.upsert({
      where: { phone_number: input.phone.trim() },
      update: { hospital_id: doctor.hospital_id },
      create: { phone_number: input.phone.trim(), hospital_id: doctor.hospital_id },
    });
    const response = await this.prismaService.patientResponse.upsert({
      where: {
        doctor_id_hospital_id_patient_id: {
          doctor_id: doctor.id,
          hospital_id: doctor.hospital_id,
          patient_id: patient.id,
        },
      },
      update: {
        department_id: doctor.department_id,
        status: 'collecting',
        intake_status: 'in_progress',
      },
      create: {
        doctor_id: doctor.id,
        hospital_id: doctor.hospital_id,
        department_id: doctor.department_id,
        patient_id: patient.id,
        intake_status: 'in_progress',
      },
      select: { id: true },
    });
    await this.prismaService.intakeMessages.deleteMany({
      where: { patient_response_id: response.id },
    });
    await this.prismaService.intakeFacts.deleteMany({
      where: { patient_response_id: response.id },
    });
    return { patientResponseId: response.id, intake_status: 'in_progress' };
  }

  async submitCheckin(input: {
    phone: string;
    doctorId: string;
    answers: Record<string, string | string[]>;
    aiSummary?: string;
  }) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { id: input.doctorId },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');
    const patient = await this.prismaService.patients.upsert({
      where: { phone_number: input.phone.trim() },
      update: { hospital_id: doctor.hospital_id },
      create: { phone_number: input.phone.trim(), hospital_id: doctor.hospital_id },
    });
    const response = await this.prismaService.patientResponse.upsert({
      where: {
        doctor_id_hospital_id_patient_id: {
          doctor_id: doctor.id,
          hospital_id: doctor.hospital_id,
          patient_id: patient.id,
        },
      },
      update: {
        department_id: doctor.department_id,
        intake_summary_text: input.aiSummary?.trim() || null,
        workflow_payload: JSON.stringify({ workflow: { status: 'queue' } }),
      },
      create: {
        doctor_id: doctor.id,
        hospital_id: doctor.hospital_id,
        department_id: doctor.department_id,
        patient_id: patient.id,
        intake_summary_text: input.aiSummary?.trim() || null,
        workflow_payload: JSON.stringify({ workflow: { status: 'queue' } }),
      },
    });
    await this.prismaService.answers.deleteMany({
      where: { patient_response_id: response.id },
    });
    const rows = Object.entries(input.answers ?? {}).map(([questionId, answer]) => ({
      patient_response_id: response.id,
      question_id: questionId,
      answer_text: Array.isArray(answer) ? answer.join(', ') : String(answer ?? ''),
      answer_json: Array.isArray(answer) ? answer : String(answer ?? ''),
    }));
    if (rows.length) await this.prismaService.answers.createMany({ data: rows });

    const queuePeers = await this.prismaService.patientResponse.findMany({
      where: { doctor_id: doctor.id },
      select: { id: true, created_at: true, updated_at: true, workflow_payload: true },
    });
    const inQueue = queuePeers
      .filter((r) => (r.workflow_payload ?? '').includes('"queue"'))
      .sort(comparePatientResponseQueueFifo);
    const idx = inQueue.findIndex((r) => r.id === response.id);
    const queueNumber = idx >= 0 ? idx + 1 : inQueue.length;
    const waitMinutes = Math.max(0, (queueNumber - 1) * 12 + 2);
    this.realtimeService.publishDoctorPatientsChanged({
      doctorId: doctor.id,
      reason: 'patient_created',
      responseId: response.id,
    });
    void this.telegramService.notifyQueueProgress(doctor.id);
    return {
      checkinId: response.id,
      acceptedAt: new Date().toISOString(),
      queueNumber,
      waitMinutes,
    };
  }

  async createTelegramLink(input: { checkinId: string; doctorId: string; phone: string }) {
    const checkin = await this.prismaService.patientResponse.findUnique({
      where: { id: input.checkinId },
      include: { patient: true },
    });
    if (!checkin) throw new NotFoundException('Check-in not found');
    if (checkin.doctor_id !== input.doctorId) throw new BadRequestException('Doctor mismatch');
    if (!this.telegramService.comparePhones(checkin.patient.phone_number, input.phone)) {
      throw new BadRequestException('Phone mismatch');
    }
    const link = this.telegramService.createDeepLink({
      checkinId: checkin.id,
      doctorId: checkin.doctor_id,
      phone: checkin.patient.phone_number,
    });
    return { url: link.url };
  }

  getCheckinDraft(phoneRaw: string) {
    return this.checkinDraftStore.get(phoneRaw.trim()) ?? null;
  }

  saveCheckinDraft(input: { phone: string }) {
    this.checkinDraftStore.set(input.phone.trim(), input);
    return input;
  }

  clearCheckinDraft(phoneRaw: string) {
    this.checkinDraftStore.delete(phoneRaw.trim());
  }
}
