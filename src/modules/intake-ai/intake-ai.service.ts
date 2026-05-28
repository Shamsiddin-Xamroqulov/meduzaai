

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { IntakeSessionStatus, Prisma } from '@prisma/client';
import OpenAI from 'openai';
import { PrismaService } from 'providers/prisma/prisma.service';
import { verifyCheckinToken } from '../../common/checkin/verify-checkin-token';
import { buildIntakeSystemPrompt } from './intake-ai-prompt-builder';
import {
  buildDoctorDashboardPayload,
  mergeCollectedFacts,
  sanitizeNewCollectedFacts,
} from './intake-ai-collected.util';
import { extractPatientComplaintLine } from './intake-ai-complaint.util';
import { StartIntakeAiDto } from './dto/start-intake-ai.dto';
import { IntakeAiMessageDto } from './dto/intake-ai-message.dto';

type IntakeState = {
  stage: number;
  collected: Record<string, unknown>;
};

type AskUserInputPayload = {
  question?: string;
  options?: Array<string | { label?: string; value?: string }>;
  allow_custom_input?: boolean;
  custom_placeholder?: string;
};

type DepartmentPromptCandidate = {
  id: string;
  name: string;
  ai_system_prompt: string | null;
};

type MatchedDepartmentPrompt = DepartmentPromptCandidate & {
  reason: string;
};

type NextQuestionPayload = {
  id: string;
  text: string;
  type: string;
  question_options: Array<{ id: string; text: string; value: string; order: number }>;
  allow_custom_input: boolean;
  custom_placeholder?: string;
} | null;

const SHORT_NON_COMPLAINT =
  /^(salom|assalomu?\s*alaykum|hello|hi|rahmat|ok|oke|xa|ha|yo['’]?q|yoq|bilmayman|yaxshi)$/i;

const DEPARTMENT_MATCH_KEYWORDS: Array<{ pattern: RegExp; keywords: string[] }> = [
  {
    pattern: /uro|urolog|urinary|nefro|nephro|androlog/i,
    keywords: [
      'siydik',
      'peshob',
      'qovuq',
      'buyrak',
      'prostata',
      'moyak',
      'tuxum',
      'jinsiy',
      'uretra',
      'achishib siyish',
      'tez tez siyish',
      'qonli siydik',
      'боль при мочеиспускании',
      'моча',
      'почка',
      'простата',
    ],
  },
  {
    pattern: /lor|ent|otolaryng|quloq|burun|tomoq/i,
    keywords: [
      'quloq',
      'burun',
      'tomoq',
      'halqum',
      'eshit',
      'bitishi',
      'sinus',
      'bodomcha',
      'ангина',
      'ухо',
      'горло',
      'нос',
    ],
  },
  {
    pattern: /cardio|kardio|yurak/i,
    keywords: ['yurak', 'kokrak', "ko'krak", 'nafas', 'hansirash', 'bosim', 'palpit', 'urishi', 'сердце', 'давление'],
  },
  {
    pattern: /gyn|gine|gyne|ayol/i,
    keywords: ['hayz', 'bachadon', 'homila', 'qindan', 'tuxumdon', 'ayol', 'homilador'],
  },
  {
    pattern: /derma|teri/i,
    keywords: ['teri', 'toshma', 'qichish', 'dog', 'allergiya', 'husnbuzar'],
  },
  {
    pattern: /neuro|nevrolog|asab/i,
    keywords: ['bosh', 'bosh aylanish', 'uvish', 'tutqanoq', 'falaj', 'asab', 'migren'],
  },
  {
    pattern: /ortho|travma|suyak|jarroh/i,
    keywords: ['suyak', 'bogim', "bo'g'im", 'sinish', 'jarohat', 'travma', 'oyoq', "qo'l", 'bel'],
  },
];

@Injectable()
export class IntakeAiService {
  private readonly logger = new Logger(IntakeAiService.name);
  private readonly openai: OpenAI | null;
  private readonly model: string;

  constructor(private readonly prismaService: PrismaService) {
    const key = process.env.OPENAI_API_KEY?.trim();
    this.openai = key ? new OpenAI({ apiKey: key }) : null;
    this.model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  }

  private parseState(input: Prisma.JsonValue | null): IntakeState {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return { stage: 1, collected: {} };
    }
    const s = input as Partial<IntakeState>;
    return {
      stage: typeof s.stage === 'number' ? Math.min(7, Math.max(1, s.stage)) : 1,
      collected:
        s.collected && typeof s.collected === 'object'
          ? (s.collected as Record<string, unknown>)
          : {},
    };
  }

  private parseOpenAiJson(raw: string) {
    const text = raw.trim();
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      const start = text.indexOf('{');
      const end = text.lastIndexOf('}');
      if (start >= 0 && end > start) {
        return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
      }
      throw new Error('OpenAI returned incomplete JSON');
    }
  }

  private async getSession(sessionId: string) {
    const row = await this.prismaService.patientResponse.findUnique({
      where: { id: sessionId },
    });
    if (!row) throw new NotFoundException('Session not found');
    return row;
  }

  private verifyOwnership(sessionDoctorId: string, dtoDoctorId: string, token: string) {
    verifyCheckinToken(token, dtoDoctorId);
    if (sessionDoctorId !== dtoDoctorId) {
      throw new BadRequestException('Session doctor mismatch');
    }
  }

  private normalizeText(input: string) {
    return input.toLowerCase().replace(/[`‘’]/g, "'").replace(/[^\p{L}\p{N}'\s]/gu, ' ');
  }

  private normalizeQuestionText(input: string) {
    return this.normalizeText(input).replace(/\s+/g, ' ').trim();
  }

  private isMeaningfulPatientAnswer(input: string) {
    const text = input.trim();
    if (!text) return false;
    if (SHORT_NON_COMPLAINT.test(text)) return false;
    if (text.length < 4 && !/\d/.test(text)) return false;
    return true;
  }

  private isSameQuestion(a: string, b: string) {
    const left = this.normalizeQuestionText(a);
    const right = this.normalizeQuestionText(b);
    if (!left || !right) return false;
    return left === right || left.includes(right) || right.includes(left);
  }

  private fallbackQuestionFromCollected(collected: Record<string, unknown>) {
    if (!collected.chief_complaint && !collected.patient_complaint_line) {
      return "Tushunarli. Asosiy bezovtalikni bir jumlada yozib bering: nima bezovta qilyapti?";
    }
    if (!collected.duration) {
      return "Bu holat qachondan beri davom etyapti?";
    }
    if (!collected.location && !collected.body_area) {
      return "Bezovtalik tananing qaysi joyida yoki qaysi sohada sezilyapti?";
    }
    if (!collected.pain_score) {
      return "Agar og'riq bo'lsa, 1 dan 10 gacha nechaga baholaysiz?";
    }
    if (!collected.symptoms) {
      return "Bunga qo'shimcha yana qanday belgilar bor?";
    }
    return "Oldin ham shunday holat bo'lganmi yoki hozir doimiy dori/allergiyangiz bormi?";
  }

  private ensurePatientAnswerCaptured(
    collected: Record<string, unknown>,
    message: string,
  ): Record<string, unknown> {
    if (!this.isMeaningfulPatientAnswer(message)) return collected;
    if (collected.chief_complaint || collected.patient_complaint_line) return collected;
    return {
      ...collected,
      chief_complaint: message.trim(),
      patient_complaint_line: message.trim(),
    };
  }

  private removeStructuredQuestionFromAssistant(
    assistant: string,
    nextQuestion: NextQuestionPayload,
  ) {
    const cleanedAssistant = assistant.trim();
    const structuredText = nextQuestion?.text?.trim();
    if (!cleanedAssistant || !structuredText) return cleanedAssistant;

    const normalizedStructured = this.normalizeQuestionText(structuredText);
    if (!normalizedStructured) return cleanedAssistant;

    const sentences = cleanedAssistant.match(/[^?!.]+[?!.]?/g) ?? [cleanedAssistant];
    const kept = sentences.filter((sentence) => {
      const normalizedSentence = this.normalizeQuestionText(sentence);
      if (!normalizedSentence) return false;
      return (
        normalizedSentence !== normalizedStructured &&
        !normalizedSentence.includes(normalizedStructured) &&
        !normalizedStructured.includes(normalizedSentence)
      );
    });

    return kept.join(' ').replace(/\s+/g, ' ').trim() || 'Tushunarli.';
  }

  private shouldSuppressAssistantWhenCardShown(
    assistant: string,
    nextQuestion: NextQuestionPayload,
  ) {
    if (!nextQuestion?.text?.trim()) return false;
    const questionCount = (assistant.match(/\?/g) ?? []).length;
    return questionCount >= 1;
  }

  private findMatchedDepartmentPrompt(
    candidates: DepartmentPromptCandidate[],
    contextText: string,
    primaryDepartmentId?: string | null,
  ): MatchedDepartmentPrompt | null {
    const normalizedContext = this.normalizeText(contextText);
    if (!normalizedContext.trim()) return null;

    for (const candidate of candidates) {
      if (!candidate.ai_system_prompt?.trim()) continue;
      if (candidate.id === primaryDepartmentId) continue;
      const normalizedName = this.normalizeText(candidate.name);

      if (normalizedName && normalizedContext.includes(normalizedName)) {
        return { ...candidate, reason: `patient text contains department name "${candidate.name}"` };
      }

      for (const { pattern, keywords } of DEPARTMENT_MATCH_KEYWORDS) {
        if (!pattern.test(candidate.name)) continue;
        const keyword = keywords.find((item) => normalizedContext.includes(this.normalizeText(item)));
        if (keyword) {
          return { ...candidate, reason: `patient text matched "${keyword}" for "${candidate.name}"` };
        }
      }
    }

    return null;
  }

  private async resolvePromptLayers(
    doctorId: string,
    contextText = '',
    collected: Record<string, unknown> = {},
  ) {
    try {
      const doctor = await this.prismaService.doctors.findUnique({
        where: { id: doctorId },
        select: {
          hospital_id: true,
          ai_intake_prompt: true,
          department: {
            select: {
              id: true,
              name: true,
              ai_system_prompt: true,
            },
          },
        },
      });
      if (!doctor) {
        return buildIntakeSystemPrompt({});
      }
      const candidates = await this.prismaService.departments.findMany({
        where: {
          hospital_id: doctor.hospital_id,
          ai_system_prompt: { not: null },
        },
        select: {
          id: true,
          name: true,
          ai_system_prompt: true,
        },
      });
      const collectedContext = Object.values(collected)
        .flatMap((value) => (Array.isArray(value) ? value : [value]))
        .filter((value) => typeof value === 'string' || typeof value === 'number')
        .join(' ');
      const matchedDepartment = this.findMatchedDepartmentPrompt(
        candidates,
        `${contextText} ${collectedContext}`,
        doctor.department?.id,
      );
      this.logger.log(
        [
          `Prompt layers for doctor=${doctorId}:`,
          `department=${doctor.department?.name ?? 'none'}`,
          `departmentPrompt=${doctor.department?.ai_system_prompt?.trim() ? 'yes' : 'no'}`,
          `matchedDepartment=${matchedDepartment?.name ?? 'none'}`,
          `matchedPrompt=${matchedDepartment?.ai_system_prompt?.trim() ? 'yes' : 'no'}`,
          `doctorPrompt=${doctor.ai_intake_prompt?.trim() ? 'yes' : 'no'}`,
        ].join(' '),
      );
      return buildIntakeSystemPrompt({
        departmentName: doctor.department?.name,
        departmentPrompt: doctor.department?.ai_system_prompt,
        matchedDepartmentReason: matchedDepartment?.reason,
        matchedDepartmentName: matchedDepartment?.name,
        matchedDepartmentPrompt: matchedDepartment?.ai_system_prompt,
        doctorPrompt: doctor.ai_intake_prompt,
      });
    } catch (err) {
      this.logger.warn(
        `resolvePromptLayers(${doctorId}) failed, using default prompt: ${err instanceof Error ? err.message : err}`,
      );
      return buildIntakeSystemPrompt({});
    }
  }

  private async resolveDoctorPrompt(doctorId: string) {
    try {
      const doctor = await this.prismaService.doctors.findUnique({
        where: { id: doctorId },
        select: { ai_intake_prompt: true },
      });
      return doctor?.ai_intake_prompt?.trim() || '';
    } catch (err) {
      this.logger.warn(
        `resolveDoctorPrompt(${doctorId}) failed: ${err instanceof Error ? err.message : err}`,
      );
      return '';
    }
  }

  private toNextQuestionFromAskInput(input: AskUserInputPayload | null | undefined) {
    const question = input?.question?.trim();
    const rawOptions = Array.isArray(input?.options) ? input.options : [];
    const options = rawOptions
      .map((opt, idx) => {
        if (typeof opt === 'string') {
          const v = opt.trim();
          if (!v) return null;
          return { id: `opt-${idx + 1}`, text: v, value: v, order: idx + 1 };
        }
        const label = String(opt?.label ?? '').trim();
        const value = String(opt?.value ?? label).trim();
        if (!label || !value) return null;
        return { id: `opt-${idx + 1}`, text: label, value, order: idx + 1 };
      })
      .filter((v): v is { id: string; text: string; value: string; order: number } => Boolean(v));
    if (!question || options.length < 2) return null;

    return {
      id: 'ask-user-input',
      text: question,
      type: 'SELECT',
      question_options: options,
      allow_custom_input: Boolean(input?.allow_custom_input),
      custom_placeholder: input?.custom_placeholder?.trim() || undefined,
    };
  }

  async start(dto: StartIntakeAiDto) {
    const session = await this.getSession(dto.session_id);
    this.verifyOwnership(session.doctor_id, dto.doctor_id, dto.checkin_token);

    const opening = `Assalomu alaykum!\nSizni hozir qanday muammo bezovta qilyapti?`;
    const state: IntakeState = { stage: 1, collected: {} };

    await this.prismaService.patientResponse.update({
      where: { id: session.id },
      data: {
        status: IntakeSessionStatus.collecting,
        intake_status: 'in_progress',
        intake_state_json: state as Prisma.InputJsonValue,
      },
    });
    await this.prismaService.intakeMessages.create({
      data: {
        patient_response_id: session.id,
        role: 'assistant',
        text: opening,
        message_type: 'text',
      },
    });

    return {
      session_id: session.id,
      assistant_reply: opening,
      intake_state: state,
      next_question: null,
    };
  }

  async message(dto: IntakeAiMessageDto) {
    const session = await this.getSession(dto.session_id);
    this.verifyOwnership(session.doctor_id, dto.doctor_id, dto.checkin_token);
    const prevState = this.parseState(session.intake_state_json);

    await this.prismaService.intakeMessages.create({
      data: {
        patient_response_id: session.id,
        role: 'patient',
        text: dto.message,
        message_type: 'patient_message',
        language: dto.language,
      },
    });

    const historyDesc = await this.prismaService.intakeMessages.findMany({
      where: { patient_response_id: session.id },
      orderBy: { created_at: 'desc' },
      take: 4,
      select: { role: true, text: true },
    });
    const history = [...historyDesc].reverse();
    const lastAssistantBeforeTurn = [...history]
      .reverse()
      .find((m) => m.role === 'assistant')?.text?.trim() ?? '';

    let assistant = "Iltimos, javobingizni aniqroq yozing.";
    let newFacts: Record<string, unknown> = {};
    let nextStage = prevState.stage;

    if (this.openai) {
      try {
        const systemPrompt = await this.resolvePromptLayers(
          session.doctor_id,
          [dto.message, history.map((m) => m.text).join(' ')].join(' '),
          prevState.collected,
        );
        const completion = await this.openai.chat.completions.create({
          model: this.model,
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: [
                'Return valid JSON only.',
                'Prompt qatlamlarini majburiy ishlat: global xulq/xavfsizlik/formatni boshqaradi, department klinik yonalishni beradi, doctor esa zid bolmagan afzalliklarni boshqaradi.',
                'Global xulq-atvor va xavfsizlik qoidalari hech qachon buzilmasin.',
                'Department prompt QR kodi egasi bolgan shifokor departmentidan keladi va klinik savollar yonalishini beradi.',
                'Doctor prompt QR egasi shifokorning oz bemorlari uchun shaxsiy intake korsatmasi. Bu bemor aynan shu doctor QR kodi orqali kirgan.',
                'Doctor prompt faqat global xavfsizlik va super admin department qoidalariga zid joyda cheklanadi; qolgan barcha joyda doctor prompt preference sifatida ustun ishlatiladi.',
                'Agar ACTIVE PROMPT LAYERS ichida Doctor prompt BOR bolsa, assistant_message doctor promptdan aniq tasir olgan keyingi savol bolishi shart.',
                'Javobni yozishdan oldin ichki tekshir: doctor promptdagi uslub, savol ketma-ketligi yoki aniqlashtirish maydonlaridan kamida bittasi hisobga olindimi. Hisobga olinmagan bolsa, javobni qayta tuz.',
                'Agar ACTIVE PROMPT LAYERS ichida departmentPrompt BOR bolsa, assistant_message department klinik yonalishiga ham mos bolsin.',
                'Bemor shikoyati departmentdan tashqarida bolsa ham, rad etma; umumiy intake savollari bilan muammoni aniqlashda davom et.',
                'Oxirgi patient xabaridan collected_facts ajrating.',
                'Latest patient message javob sifatida oqilishi shart. Uni e’tiborsiz qoldirma.',
                'Oldingi assistant savolini aynan takrorlama. Agar bemor javob bergan bolsa, keyingi yetishmayotgan maydonni sora.',
                'Salom/ha/yoq/rahmat kabi qisqa javoblarni chief_complaint qilmang.',
                "assistant_message bemorga korinadi: faqat 1 yoki 2 ta qisqa, aniq savol yozing.",
                "ask_user_input qaytarmang. Structured question cards ishlatilmaydi.",
                "Tashxis qoymang, dori tavsiya qilmang, tibbiyotdan tashqari mavzuga chiqmang.",
                `Current stage: ${prevState.stage}`,
                `Already collected: ${JSON.stringify(prevState.collected)}`,
                `Latest patient message: ${dto.message}`,
                'Chat history:',
                history.map((m) => `${m.role}: ${m.text}`).join('\n'),
              ].join('\n'),
            },
          ],
          response_format: { type: 'json_object' },
          temperature: 0.2,
          max_tokens: 320,
        });
        const raw = completion.choices[0]?.message?.content?.trim();
        if (raw) {
          const parsed = this.parseOpenAiJson(raw);
          const collectedFacts =
            parsed.collected_facts &&
            typeof parsed.collected_facts === 'object' &&
            !Array.isArray(parsed.collected_facts)
              ? (parsed.collected_facts as Record<string, unknown>)
              : {};
          newFacts = sanitizeNewCollectedFacts(collectedFacts);
          assistant =
            typeof parsed.assistant_message === 'string' && parsed.assistant_message.trim()
              ? parsed.assistant_message.trim()
              : assistant;
          if (typeof parsed.next_stage === 'number') {
            nextStage = Math.min(7, Math.max(1, parsed.next_stage));
          }
        }
      } catch (err) {
        this.logger.error(
          `OpenAI intake message failed (session=${session.id}): ${err instanceof Error ? err.message : err}`,
        );
        assistant =
          "Vaqtinchalik texnik xatolik. Iltimos, javobingizni qisqa va aniq yozing (masalan: qayeri og'riyapti, qachondan).";
      }
    } else {
      this.logger.warn('OPENAI_API_KEY yoq - intake AI javobsiz ishlayapti');
    }

    const mergedCollected = this.ensurePatientAnswerCaptured(
      mergeCollectedFacts(prevState.collected, newFacts),
      dto.message,
    );
    if (lastAssistantBeforeTurn && this.isSameQuestion(assistant, lastAssistantBeforeTurn)) {
      assistant = this.fallbackQuestionFromCollected(mergedCollected);
    }
    const nextState: IntakeState = {
      stage: nextStage,
      collected: mergedCollected,
    };
    await this.prismaService.intakeMessages.create({
      data: {
        patient_response_id: session.id,
        role: 'assistant',
        text: assistant,
        message_type: 'text',
        language: dto.language,
      },
    });
    const complaintLine = extractPatientComplaintLine(
      history.map((m) => ({ role: m.role, text: m.text })),
      nextState.collected,
    );
    const collectedWithComplaint = complaintLine
      ? { ...nextState.collected, patient_complaint_line: complaintLine }
      : nextState.collected;
    const stateToSave: IntakeState = {
      stage: nextState.stage,
      collected: collectedWithComplaint,
    };

    const riskFromFacts =
      typeof stateToSave.collected.risk_level === 'string'
        ? stateToSave.collected.risk_level
        : undefined;

    await this.prismaService.patientResponse.update({
      where: { id: session.id },
      data: {
        intake_state_json: stateToSave as Prisma.InputJsonValue,
        intake_summary_text: complaintLine || session.intake_summary_text,
        ...(riskFromFacts ? { intake_risk_level: riskFromFacts } : {}),
      },
    });

    return {
      assistant_reply: assistant,
      intake_state: stateToSave,
      new_facts: newFacts,
      next_question: null,
    };
  }

  async getDashboardForDoctor(userId: string, sessionId: string) {
    try {
      const doctor = await this.prismaService.doctors.findUnique({
        where: { user_id: userId },
      });
      if (!doctor) throw new NotFoundException('Doctor not found');

      const response = await this.prismaService.patientResponse.findUnique({
        where: { id: sessionId },
        include: {
          intake_messages: { orderBy: { created_at: 'asc' } },
        },
      });
      if (!response || response.doctor_id !== doctor.id) {
        throw new NotFoundException('Session not found');
      }

      const state = this.parseState(response.intake_state_json);
      const chatLines = response.intake_messages.map((m) => ({
        role: m.role,
        text: m.text ?? '',
      }));

      return buildDoctorDashboardPayload({
        collected: state.collected,
        stage: state.stage,
        chatLines,
        dbRiskLevel: response.intake_risk_level,
      });
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(
        `getDashboardForDoctor(${sessionId}) failed: ${err instanceof Error ? err.message : err}`,
      );
      throw err;
    }
  }
}
