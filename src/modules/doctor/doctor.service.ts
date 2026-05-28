import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUserContext } from '../../common/auth/auth-user-context';
import { QuestionScope } from '@prisma/client';
import { CreateDoctorDto } from './dto/create-doctor.dto';
import { UpdateDoctorDto } from './dto/update-doctor.dto';
import { PrismaService } from 'providers/prisma/prisma.service';
import { CloudinaryService } from '../../../providers/cloudinary/cloudinary.service';
import { TelegramService } from '../telegram/telegram.service';
import { comparePatientResponseQueueFifo } from '../../common/patient-response-queue.util';
import { buildDoctorCheckinUrl } from '../../common/checkin/build-doctor-checkin-url';
import { RealtimeService } from '../../common/realtime/realtime.service';

@Injectable()
export class DoctorService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly cloudinaryService: CloudinaryService,
    private readonly telegramService: TelegramService,
    private readonly realtimeService: RealtimeService,
  ) {}
  private readonly archiveAfterMs = 24 * 60 * 60 * 1000;
  private readonly appTimeZone = process.env.APP_TIMEZONE ?? 'Asia/Tashkent';

  private buildDoctorAvatarPublicId(doctorId: string) {
    return `doctors/${doctorId}/avatar`;
  }
  private readonly doctorAvatarFolder = 'medcore/avatars';
  private formatLocalYmd(date: Date): string {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: this.appTimeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const year = parts.find((part) => part.type === 'year')?.value ?? '1970';
    const month = parts.find((part) => part.type === 'month')?.value ?? '01';
    const day = parts.find((part) => part.type === 'day')?.value ?? '01';
    return `${year}-${month}-${day}`;
  }
  private parseAiAnalysisMeta(aiAnalysis: string | null | undefined): {
    aiSummary: string;
    status: 'queue' | 'in_progress' | 'completed' | 'history';
    diagnosis: string;
    notes: string;
    consultationDuration: number;
    completedAt: string | null;
  } {
    if (!aiAnalysis?.trim()) {
      return {
        aiSummary: '',
        status: 'queue',
        diagnosis: '',
        notes: '',
        consultationDuration: 0,
        completedAt: null,
      };
    }
    try {
      const parsed = JSON.parse(aiAnalysis) as {
        aiSummary?: unknown;
        workflow?: {
          status?: unknown;
          diagnosis?: unknown;
          notes?: unknown;
          consultationDuration?: unknown;
          completedAt?: unknown;
        };
      };
      const status =
        parsed?.workflow?.status === 'in_progress' ||
        parsed?.workflow?.status === 'completed' ||
        parsed?.workflow?.status === 'history'
          ? parsed.workflow.status
          : 'queue';
      const diagnosis =
        typeof parsed?.workflow?.diagnosis === 'string'
          ? parsed.workflow.diagnosis
          : '';
      const notes =
        typeof parsed?.workflow?.notes === 'string' ? parsed.workflow.notes : '';
      const consultationDuration =
        typeof parsed?.workflow?.consultationDuration === 'number'
          ? parsed.workflow.consultationDuration
          : 0;
      const aiSummary =
        typeof parsed?.aiSummary === 'string' ? parsed.aiSummary : aiAnalysis;
      const completedAt =
        typeof parsed?.workflow?.completedAt === 'string' &&
        parsed.workflow.completedAt.trim().length > 0
          ? parsed.workflow.completedAt
          : null;
      return { aiSummary, status, diagnosis, notes, consultationDuration, completedAt };
    } catch {
      return {
        aiSummary: aiAnalysis,
        status: 'queue',
        diagnosis: '',
        notes: '',
        consultationDuration: 0,
        completedAt: null,
      };
    }
  }

  private serializeAiAnalysisMeta(input: {
    aiSummary: string;
    status: 'queue' | 'in_progress' | 'completed' | 'history';
    diagnosis: string;
    notes: string;
    consultationDuration: number;
    completedAt: string | null;
  }) {
    return JSON.stringify({
      aiSummary: input.aiSummary,
      workflow: {
        status: input.status,
        diagnosis: input.diagnosis,
        notes: input.notes,
        consultationDuration: input.consultationDuration,
        completedAt: input.completedAt,
      },
    });
  }
  private getEffectiveStatus(
    meta: ReturnType<DoctorService['parseAiAnalysisMeta']>,
    responseUpdatedAt: Date,
  ): 'queue' | 'in_progress' | 'completed' | 'history' {
    if (meta.status !== 'completed') {
      return meta.status;
    }
    const completedAtDate = meta.completedAt ? new Date(meta.completedAt) : responseUpdatedAt;
    if (!Number.isFinite(completedAtDate.getTime())) {
      return 'completed';
    }
    const ageMs = Date.now() - completedAtDate.getTime();
    return ageMs >= this.archiveAfterMs ? 'history' : 'completed';
  }

  /**
   * Best-effort coercion of the JSON column into a typed FinalAiSummary.
   * Returns null when the value is missing / unparsable so the UI can fall
   * back to legacy text.
   */
  private coerceAiAnalysisJson(value: unknown): Record<string, unknown> | null {
    if (value == null) return null;
    if (typeof value !== 'object' || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  }

  private normalizeRiskLevel(
    value: string | null | undefined,
  ): 'low' | 'medium' | 'high' | null {
    if (value === 'low' || value === 'medium' || value === 'high') return value;
    return null;
  }

  private async archiveExpiredCompletedResponses(
    responses: Array<{ id: string; updated_at: Date; workflow_payload: string | null }>,
  ) {
    const toArchive = responses
      .map((response) => {
        const meta = this.parseAiAnalysisMeta(response.workflow_payload);
        const effectiveStatus = this.getEffectiveStatus(meta, response.updated_at);
        if (meta.status === 'completed' && effectiveStatus === 'history') {
          return { responseId: response.id, meta };
        }
        return null;
      })
      .filter((item): item is { responseId: string; meta: ReturnType<DoctorService['parseAiAnalysisMeta']> } => Boolean(item));

    if (toArchive.length === 0) {
      return;
    }

    await this.prismaService.$transaction(
      toArchive.map((item) =>
        this.prismaService.patientResponse.update({
          where: { id: item.responseId },
          data: {
            workflow_payload: this.serializeAiAnalysisMeta({
              ...item.meta,
              status: 'history',
            }),
          },
        }),
      ),
    );
  }
  async create(dto: CreateDoctorDto) {
    const exists = await this.prismaService.doctors.findUnique({
      where: { user_id: dto.user_id },
    });
    if (exists) throw new ConflictException('Doctor already exist');
    const [hospital, department] = await Promise.all([
      dto.hospital_id
        ? this.prismaService.hospitals.findUnique({
            where: { id: dto.hospital_id },
          })
        : null,
      dto.department_id
        ? this.prismaService.departments.findUnique({
            where: { id: dto.department_id },
          })
        : null,
    ]);
    if (!hospital) throw new NotFoundException('Hospital not found');
    if (!department) throw new NotFoundException('Department not found');
    const doctor = await this.prismaService.$transaction(async (tx) => {
      const createdDoctor = await tx.doctors.create({
        data: dto,
      });

      const templateQuestions = await tx.questions.findMany({
        where: {
          scope: QuestionScope.TEMPLATE,
          hospital_id: dto.hospital_id,
          department_id: dto.department_id,
          doctor_id: null,
        },
        include: { question_options: true },
        orderBy: { order: 'asc' },
      });

      for (const templateQuestion of templateQuestions) {
        const clonedQuestion = await tx.questions.create({
          data: {
            department_id: templateQuestion.department_id,
            hospital_id: templateQuestion.hospital_id,
            doctor_id: createdDoctor.id,
            source_question_id: templateQuestion.id,
            scope: QuestionScope.DOCTOR,
            answer_mode: templateQuestion.answer_mode,
            text: templateQuestion.text,
            type: templateQuestion.type,
            is_required: templateQuestion.is_required,
            order: templateQuestion.order,
          },
        });

        if (templateQuestion.question_options.length > 0) {
          await tx.questionOptions.createMany({
            data: templateQuestion.question_options.map((option) => ({
              question_id: clonedQuestion.id,
              text: option.text,
              value: option.value,
              order: option.order,
            })),
          });
        }
      }

      return createdDoctor;
    });
    const doctorUrl = buildDoctorCheckinUrl(hospital.id, department.name, doctor.id);
    return {
      id: doctor.id,
      user_id: doctor.user_id,
      hospital_id: doctor.hospital_id,
      department_id: doctor.department_id,
      specialization: doctor.specialization,
      doctorUrl,
      created_at: doctor.created_at,
      updated_at: doctor.updated_at,
    };
  }

  async findAll() {
    const doctors = await this.prismaService.doctors.findMany({
      include: { hospital: true, department: true, users: { select: { phone_number: true } } },
    });
    return doctors.map((doctor) => ({
      ...doctor,
      doctorUrl: buildDoctorCheckinUrl(doctor.hospital_id, doctor.department.name, doctor.id),
    }));
  }

  private async getDoctorPatientStats(doctorId: string): Promise<{
    todayPatients: number;
    totalPatients: number;
    weeklyAvgPatients: number;
  }> {
    const rows = await this.prismaService.patientResponse.findMany({
      where: { doctor_id: doctorId },
      select: { created_at: true },
    });
    const todayYmd = this.formatLocalYmd(new Date());
    const todayPatients = rows.filter((r) => this.formatLocalYmd(r.created_at) === todayYmd).length;
    const totalPatients = rows.length;
    const last7 = new Set<string>();
    for (let i = 0; i < 7; i += 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      last7.add(this.formatLocalYmd(d));
    }
    const weekCount = rows.filter((r) => last7.has(this.formatLocalYmd(r.created_at))).length;
    const weeklyAvgPatients = Math.round((weekCount / 7) * 10) / 10;
    return { todayPatients, totalPatients, weeklyAvgPatients };
  }

  async findOne(id: string) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { id },
      include: { hospital: true, department: true, users: { select: { phone_number: true } } },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');
    const stats = await this.getDoctorPatientStats(id);
    const { users, ...rest } = doctor;
    return {
      ...rest,
      doctorUrl: buildDoctorCheckinUrl(doctor.hospital_id, doctor.department.name, doctor.id),
      phone_number: users?.phone_number ?? null,
      todayPatients: stats.todayPatients,
      totalPatients: stats.totalPatients,
      weeklyAvgPatients: stats.weeklyAvgPatients,
    };
  }

  private async assertStaffCanAccessDoctorRecord(doctorId: string, user: AuthUserContext) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { id: doctorId },
      select: { id: true, hospital_id: true },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');
    if (user.role === 'SUPER_ADMIN') return doctor;
    if (user.role === 'HOSPITAL_ADMIN') {
      if (!user.hospitalId || user.hospitalId !== doctor.hospital_id) {
        throw new ForbiddenException('Forbidden');
      }
      return doctor;
    }
    throw new ForbiddenException('Forbidden');
  }

  async findPatientsForDoctorAsStaff(doctorId: string, user: AuthUserContext) {
    await this.assertStaffCanAccessDoctorRecord(doctorId, user);
    return this.buildPatientListForDoctor(doctorId);
  }

  async findAnalyticsForDoctorAsStaff(doctorId: string, user: AuthUserContext) {
    await this.assertStaffCanAccessDoctorRecord(doctorId, user);
    return this.buildAnalyticsForDoctor(doctorId);
  }

  /** Joriy foydalanuvchi (JWT user_id) bo‘yicha shifokor kartasi — profil sahifasi uchun. */
  async findProfileByUserId(userId: string) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { user_id: userId },
      include: { hospital: true, department: true },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');
    return {
      ...doctor,
      doctorUrl: buildDoctorCheckinUrl(doctor.hospital_id, doctor.department.name, doctor.id),
    };
  }

  async getMyIntakePrompt(userId: string) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { user_id: userId },
      select: { id: true, ai_intake_prompt: true },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');
    return { ai_intake_prompt: doctor.ai_intake_prompt ?? null };
  }

  async updateMyIntakePrompt(userId: string, ai_intake_prompt: string | null) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { user_id: userId },
      select: { id: true },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');
    const trimmed = ai_intake_prompt?.trim() ?? '';
    return this.prismaService.doctors.update({
      where: { id: doctor.id },
      data: { ai_intake_prompt: trimmed || null },
      select: { id: true, ai_intake_prompt: true },
    });
  }

  async update(id: string, dto: UpdateDoctorDto) {
    await this.findOne(id);
    return this.prismaService.doctors.update({ where: { id }, data: dto });
  }

  async findMyPatients(userId: string) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { user_id: userId },
      select: { id: true },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');
    return this.buildPatientListForDoctor(doctor.id);
  }

  private async buildPatientListForDoctor(doctorId: string) {
    const responsesForArchive = await this.prismaService.patientResponse.findMany({
      where: { doctor_id: doctorId },
      include: { patient: true, answers: { include: { question: true } } },
      orderBy: { created_at: 'asc' },
    });
    await this.archiveExpiredCompletedResponses(
      responsesForArchive.map((response) => ({
        id: response.id,
        updated_at: response.updated_at,
        workflow_payload: response.workflow_payload,
      })),
    );

    const responses = await this.prismaService.patientResponse.findMany({
      where: { doctor_id: doctorId },
      include: { patient: true, answers: { include: { question: true } } },
      orderBy: { created_at: 'asc' },
    });

    const queueNumberById = new Map<string, number>();
    const queueOrdered = responses
      .map((response) => ({
        response,
        meta: this.parseAiAnalysisMeta(response.workflow_payload),
      }))
      .filter(({ response, meta }) => {
        const effectiveStatus = this.getEffectiveStatus(meta, response.updated_at);
        return effectiveStatus === 'queue';
      })
      .sort((a, b) => comparePatientResponseQueueFifo(a.response, b.response));
    queueOrdered.forEach((item, index) => {
      queueNumberById.set(item.response.id, index + 1);
    });

    return responses.map((response) => {
      const meta = this.parseAiAnalysisMeta(response.workflow_payload);
      const effectiveStatus = this.getEffectiveStatus(meta, response.updated_at);
      const createdAt = response.created_at;
      const queueTime = createdAt.toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const symptoms = response.answers
        .map((answer) => answer.answer_text?.trim())
        .filter(
          (text): text is string =>
            Boolean(text) &&
            text.toLowerCase() !== 'yes' &&
            text.toLowerCase() !== 'no' &&
            text.length > 2,
        )
        .slice(0, 5);
      const phone = response.patient.phone_number;
      const shortPhone = phone.length >= 4 ? phone.slice(-4) : phone;
      const aiAnalysisStructured = this.coerceAiAnalysisJson(
        response.intake_summary_json,
      );
      const aiRiskLevel = this.normalizeRiskLevel(response.intake_risk_level);
      const computedRisk =
        aiRiskLevel === 'high'
          ? 'high'
          : aiRiskLevel === 'low'
            ? 'low'
            : 'medium';

      return {
        id: response.id,
        name: `Bemor ${shortPhone}`,
        phone,
        age: 0,
        gender: 'male',
        status: effectiveStatus,
        queueTime,
        queueNumber: effectiveStatus === 'queue' ? (queueNumberById.get(response.id) ?? 0) : 0,
        riskLevel: computedRisk,
        doctorId: doctorId,
        hospitalId: response.hospital_id,
        symptoms,
        riskFactors: [],
        notes: meta.notes,
        aiSummary: meta.aiSummary,
        diagnosis: meta.diagnosis,
        date: this.formatLocalYmd(createdAt),
        consultationDuration: meta.consultationDuration,
        questionnaireAnswers: response.answers.map((answer) => ({
          questionId: answer.question_id,
          questionText: answer.question?.text ?? '',
          answerText: answer.answer_text,
        })),
        aiAnalysisStructured,
        aiStatus: response.intake_status ?? null,
        aiRiskLevel,
        aiSummaryText: response.intake_summary_text ?? null,
      };
    });
  }

  async findMyAnalytics(userId: string) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { user_id: userId },
      select: { id: true },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');
    return this.buildAnalyticsForDoctor(doctor.id);
  }

  private async buildAnalyticsForDoctor(doctorId: string) {
    const responses = await this.prismaService.patientResponse.findMany({
      where: { doctor_id: doctorId },
      select: {
        created_at: true,
        workflow_payload: true,
      },
      orderBy: { created_at: 'asc' },
    });

    const byDay = new Map<
      string,
      { patients: number; diagnoses: number; durationSum: number; durationCount: number }
    >();

    for (const response of responses) {
      const key = this.formatLocalYmd(response.created_at);
      const current = byDay.get(key) ?? {
        patients: 0,
        diagnoses: 0,
        durationSum: 0,
        durationCount: 0,
      };
      current.patients += 1;
      const meta = this.parseAiAnalysisMeta(response.workflow_payload);
      if (meta.diagnosis.trim().length > 0) current.diagnoses += 1;
      if (meta.consultationDuration > 0) {
        current.durationSum += meta.consultationDuration;
        current.durationCount += 1;
      }
      byDay.set(key, current);
    }

    return Array.from(byDay.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, value]) => ({
        date,
        patients: value.patients,
        diagnoses: value.diagnoses,
        avgDuration:
          value.durationCount > 0
            ? Math.round(value.durationSum / value.durationCount)
            : 0,
      }));
  }

  /**
   * Doctor-scoped detail endpoint: returns the same shape as a row from
   * `findMyPatients` plus the chronologically ordered chat transcript. The
   * caller (controller) enforces JWT + role; we still verify ownership here.
   */
  async findMyPatientById(userId: string, responseId: string) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { user_id: userId },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');

    const response = await this.prismaService.patientResponse.findUnique({
      where: { id: responseId },
      include: {
        patient: true,
        answers: { include: { question: true }, orderBy: { created_at: 'asc' } },
        intake_messages: { orderBy: { created_at: 'asc' } },
      },
    });
    if (!response) throw new NotFoundException('Patient response not found');
    if (response.doctor_id !== doctor.id) {
      throw new BadRequestException(
        'You can only view your own Patient Responses',
      );
    }

    const meta = this.parseAiAnalysisMeta(response.workflow_payload);
    const effectiveStatus = this.getEffectiveStatus(meta, response.updated_at);
    const createdAt = response.created_at;
    const queueTime = createdAt.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const phone = response.patient.phone_number;
    const shortPhone = phone.length >= 4 ? phone.slice(-4) : phone;
    const symptoms = response.answers
      .map((answer) => answer.answer_text?.trim())
      .filter(
        (text): text is string =>
          Boolean(text) &&
          text.toLowerCase() !== 'yes' &&
          text.toLowerCase() !== 'no' &&
          text.length > 2,
      )
      .slice(0, 5);
    const aiAnalysisStructured = this.coerceAiAnalysisJson(
      response.intake_summary_json,
    );
    const aiRiskLevel = this.normalizeRiskLevel(response.intake_risk_level);
    const computedRisk =
      aiRiskLevel === 'high'
        ? 'high'
        : aiRiskLevel === 'low'
          ? 'low'
          : 'medium';

    return {
      id: response.id,
      name: `Bemor ${shortPhone}`,
      phone,
      age: 0,
      gender: 'male',
      status: effectiveStatus,
      queueTime,
      queueNumber: 0,
      riskLevel: computedRisk,
      doctorId: doctor.id,
      hospitalId: doctor.hospital_id,
      symptoms,
      riskFactors: [],
      notes: meta.notes,
      aiSummary: meta.aiSummary,
      diagnosis: meta.diagnosis,
      date: this.formatLocalYmd(createdAt),
      consultationDuration: meta.consultationDuration,
      questionnaireAnswers: response.answers.map((answer) => ({
        questionId: answer.question_id,
        questionText: answer.question?.text ?? '',
        answerText: answer.answer_text,
      })),
      aiAnalysisStructured,
      aiStatus: response.intake_status ?? null,
      aiRiskLevel,
      aiSummaryText: response.intake_summary_text ?? null,
      aiMessages: response.intake_messages.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        messageType: m.message_type,
        questionKey: m.question_key,
        answerValue: m.answer_value,
        language: m.language,
        metadata: m.metadata as Record<string, unknown> | null,
        createdAt: m.created_at.toISOString(),
      })),
    };
  }

  async updateMyPatientStatus(
    userId: string,
    responseId: string,
    input: {
      status: 'queue' | 'in_progress' | 'completed' | 'history';
      diagnosis?: string;
      notes?: string;
      consultationDuration?: number;
    },
  ) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { user_id: userId },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');

    const response = await this.prismaService.patientResponse.findUnique({
      where: { id: responseId },
      include: { answers: { include: { question: true } }, patient: true },
    });
    if (!response || response.doctor_id !== doctor.id) {
      throw new NotFoundException('Patient response not found');
    }
    if (input.consultationDuration !== undefined && input.consultationDuration < 0) {
      throw new BadRequestException('consultationDuration must be >= 0');
    }

    const currentMeta = this.parseAiAnalysisMeta(response.workflow_payload);
    const nextMeta = {
      aiSummary: currentMeta.aiSummary,
      status: input.status,
      diagnosis: input.diagnosis ?? currentMeta.diagnosis,
      notes: input.notes ?? currentMeta.notes,
      consultationDuration:
        input.consultationDuration ?? currentMeta.consultationDuration,
      completedAt:
        input.status === 'completed'
          ? new Date().toISOString()
          : input.status === 'history'
            ? currentMeta.completedAt ?? new Date().toISOString()
            : null,
    };

    const updated = await this.prismaService.patientResponse.update({
      where: { id: responseId },
      data: { workflow_payload: this.serializeAiAnalysisMeta(nextMeta) },
      include: { answers: { include: { question: true } }, patient: true },
    });

    const queueTime = updated.created_at.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const phone = updated.patient.phone_number;
    const shortPhone = phone.length >= 4 ? phone.slice(-4) : phone;

    if (nextMeta.status === 'in_progress') {
      await this.telegramService.notifyTurnStarted({
        checkinId: updated.id,
        doctorName: doctor.full_name ?? undefined,
      });
      await this.telegramService.notifyQueueProgress(doctor.id);
    }
    this.realtimeService.publishDoctorPatientsChanged({
      doctorId: doctor.id,
      reason: 'patient_status_updated',
      responseId: updated.id,
    });

    return {
      id: updated.id,
      name: `Bemor ${shortPhone}`,
      phone,
      age: 0,
      gender: 'male',
      status: nextMeta.status,
      queueTime,
      queueNumber: nextMeta.status === 'queue' ? 1 : 0,
      riskLevel: 'medium',
      doctorId: doctor.id,
      hospitalId: doctor.hospital_id,
      symptoms: updated.answers
        .map((answer) => answer.answer_text?.trim())
        .filter(
          (text): text is string =>
            Boolean(text) &&
            text.toLowerCase() !== 'yes' &&
            text.toLowerCase() !== 'no' &&
            text.length > 2,
        )
        .slice(0, 5),
      riskFactors: [],
      notes: nextMeta.notes,
      aiSummary: nextMeta.aiSummary,
      diagnosis: nextMeta.diagnosis,
      date: this.formatLocalYmd(updated.created_at),
      consultationDuration: nextMeta.consultationDuration,
      questionnaireAnswers: updated.answers.map((answer) => ({
        questionId: answer.question_id,
        questionText: answer.question?.text ?? '',
        answerText: answer.answer_text,
      })),
    };
  }

  async updateAvatarByUserId(userId: string, avatarUrl: string) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { user_id: userId },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');

    const avatarRows = await this.prismaService.$queryRaw<
      Array<{ avatar: string | null; avatar_public_id: string | null }>
    >`
      SELECT "avatar", "avatar_public_id"
      FROM "Doctors"
      WHERE "id" = ${doctor.id}
      LIMIT 1
    `;
    const existingAvatar = avatarRows[0]?.avatar ?? null;
    const existingPublicId = avatarRows[0]?.avatar_public_id ?? null;
    const publicId = existingPublicId ?? this.buildDoctorAvatarPublicId(doctor.id);
    const uploadedAvatar = existingAvatar
      ? await this.cloudinaryService.updateImage({
          publicId,
          file: avatarUrl,
          folder: this.doctorAvatarFolder,
        })
      : await this.cloudinaryService.createImage({
          publicId,
          file: avatarUrl,
          folder: this.doctorAvatarFolder,
        });

    await this.prismaService.$executeRaw`
      UPDATE "Doctors"
      SET "avatar" = ${uploadedAvatar.secureUrl},
          "avatar_public_id" = ${uploadedAvatar.publicId}
      WHERE "id" = ${doctor.id}
    `;
    return {
      id: doctor.id,
      avatar: uploadedAvatar.secureUrl,
      avatar_public_id: uploadedAvatar.publicId,
    };
  }

  async remove(id: string) {
    await this.findOne(id);
    const avatarRow = await this.prismaService.$queryRaw<Array<{ avatar_public_id: string | null }>>`
      SELECT "avatar_public_id"
      FROM "Doctors"
      WHERE "id" = ${id}
      LIMIT 1
    `;
    const publicId = avatarRow[0]?.avatar_public_id ?? null;

    const deletedDoctor = await this.prismaService.$transaction(async (tx) => {
      const responses = await tx.patientResponse.findMany({
        where: { doctor_id: id },
        select: { id: true },
      });
      const responseIds = responses.map((response) => response.id);

      if (responseIds.length > 0) {
        await tx.answers.deleteMany({
          where: { patient_response_id: { in: responseIds } },
        });
        await tx.patientResponse.deleteMany({
          where: { id: { in: responseIds } },
        });
      }

      const doctorQuestions = await tx.questions.findMany({
        where: { doctor_id: id },
        select: { id: true },
      });
      const doctorQuestionIds = doctorQuestions.map((question) => question.id);

      if (doctorQuestionIds.length > 0) {
        await tx.questionOptions.deleteMany({
          where: { question_id: { in: doctorQuestionIds } },
        });
        await tx.questions.deleteMany({
          where: { id: { in: doctorQuestionIds } },
        });
      }

      return tx.doctors.delete({ where: { id } });
    });

    if (publicId) {
      void this.cloudinaryService.deleteImage(publicId).catch(() => {
        // Doctor deletion should not fail because of remote avatar cleanup.
      });
    }

    return deletedDoctor;
  }
}
