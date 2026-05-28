import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { QuestionAnswerMode, QuestionScope, QuestionType } from '@prisma/client';
import { CreateTemplateQuestionDto, CreateScopedQuestionDto } from './dto/create-scoped-question.dto';
import { UpdateScopedQuestionDto } from './dto/update-scoped-question.dto';
import { PrismaService } from 'providers/prisma/prisma.service';
import type { AuthUserContext } from '../../common/auth/auth-user-context';

@Injectable()
export class QuestionService {
  constructor(private readonly prismaService: PrismaService) {}
  private readonly yesNoOptions = [
    { text: 'HA', value: 'yes', order: 1 },
    { text: "YO'Q", value: 'no', order: 2 },
  ];

  private async nextOrderForDepartment(
    departmentId: string,
    scope: QuestionScope,
    doctorId?: string,
  ): Promise<number> {
    const latest = await this.prismaService.questions.findFirst({
      where: {
        department_id: departmentId,
        scope,
        doctor_id: doctorId ?? null,
      },
      orderBy: { order: 'desc' },
    });
    return (latest?.order ?? 0) + 1;
  }

  private resolveType(answerMode: QuestionAnswerMode): QuestionType {
    return answerMode === QuestionAnswerMode.FREE_TEXT
      ? QuestionType.TEXT
      : QuestionType.SELECT;
  }

  private async getDoctorByUser(userId: string) {
    const doctor = await this.prismaService.doctors.findUnique({
      where: { user_id: userId },
    });
    if (!doctor) throw new NotFoundException('Doctor profile not found');
    return doctor;
  }

  private async syncQuestionOptions(id: string, answerMode: QuestionAnswerMode) {
    await this.prismaService.questionOptions.deleteMany({
      where: { question_id: id },
    });
    if (answerMode === QuestionAnswerMode.YES_NO) {
      await this.prismaService.questionOptions.createMany({
        data: this.yesNoOptions.map((option) => ({
          question_id: id,
          text: option.text,
          value: option.value,
          order: option.order,
        })),
      });
    }
  }

  async createTemplateQuestion(user: AuthUserContext, dto: CreateTemplateQuestionDto) {
    const department = await this.prismaService.departments.findUnique({
      where: { id: dto.department_id },
    });
    if (!department) throw new NotFoundException('Department not found');
    if (!department.hospital_id) {
      throw new NotFoundException('Department hospital is not configured');
    }
    const departmentHospitalId = department.hospital_id;
    if (user.role === 'HOSPITAL_ADMIN' && user.hospitalId !== department.hospital_id) {
      throw new NotFoundException('Department not found');
    }
    const answerMode = dto.answer_mode ?? QuestionAnswerMode.YES_NO;
    const exists = await this.prismaService.questions.findFirst({
      where: {
        scope: QuestionScope.TEMPLATE,
        department_id: department.id,
        doctor_id: null,
        text: dto.text,
      },
    });
    if (exists) throw new ConflictException('Question already exist');
    const nextOrder =
      dto.order ??
      (await this.nextOrderForDepartment(
        department.id,
        QuestionScope.TEMPLATE,
      ));
    return this.prismaService.$transaction(async (tx) => {
      const created = await tx.questions.create({
        data: {
          department_id: department.id,
          hospital_id: departmentHospitalId,
          doctor_id: null,
          source_question_id: null,
          scope: QuestionScope.TEMPLATE,
          answer_mode: answerMode,
          text: dto.text,
          type: this.resolveType(answerMode),
          is_required: dto.is_required ?? answerMode === QuestionAnswerMode.YES_NO,
          order: nextOrder,
        },
        include: { departments: true },
      });
      if (answerMode === QuestionAnswerMode.YES_NO) {
        await tx.questionOptions.createMany({
          data: this.yesNoOptions.map((option) => ({
            question_id: created.id,
            text: option.text,
            value: option.value,
            order: option.order,
          })),
        });
      }
      return created;
    });
  }

  async findTemplateQuestions(user: AuthUserContext, departmentId?: string) {
    return this.prismaService.questions.findMany({
      where: {
        scope: QuestionScope.TEMPLATE,
        doctor_id: null,
        ...(departmentId ? { department_id: departmentId } : {}),
        ...(user.role === 'HOSPITAL_ADMIN' && user.hospitalId
          ? { hospital_id: user.hospitalId }
          : {}),
      },
      include: { departments: true },
      orderBy: [{ department_id: 'asc' }, { order: 'asc' }],
    });
  }

  async updateTemplateQuestion(
    user: AuthUserContext,
    id: string,
    updateQuestionDto: UpdateScopedQuestionDto,
  ) {
    const findQuestion = await this.prismaService.questions.findUnique({
      where: { id },
      include: { departments: true },
    });
    if (
      !findQuestion ||
      findQuestion.scope !== QuestionScope.TEMPLATE ||
      findQuestion.doctor_id
    ) {
      throw new NotFoundException('Question not found');
    }
    if (
      user.role === 'HOSPITAL_ADMIN' &&
      user.hospitalId !== findQuestion.hospital_id
    ) {
      throw new NotFoundException('Question not found');
    }
    const answerMode = updateQuestionDto.answer_mode ?? findQuestion.answer_mode;
    const updated = await this.prismaService.questions.update({
      where: { id },
      data: {
        text: updateQuestionDto.text,
        order: updateQuestionDto.order,
        answer_mode: answerMode,
        type: this.resolveType(answerMode),
        is_required: updateQuestionDto.is_required,
      },
    });
    await this.syncQuestionOptions(id, answerMode);
    return updated;
  }

  async removeTemplateQuestion(user: AuthUserContext, id: string) {
    const findQuestion = await this.prismaService.questions.findUnique({
      where: { id },
    });
    if (
      !findQuestion ||
      findQuestion.scope !== QuestionScope.TEMPLATE ||
      findQuestion.doctor_id
    ) {
      throw new NotFoundException('Question not found');
    }
    if (
      user.role === 'HOSPITAL_ADMIN' &&
      user.hospitalId !== findQuestion.hospital_id
    ) {
      throw new NotFoundException('Question not found');
    }
    await this.prismaService.$transaction(async (tx) => {
      await tx.answers.deleteMany({
        where: { question_id: id },
      });
      await tx.questionOptions.deleteMany({
        where: { question_id: id },
      });
      await tx.questions.delete({ where: { id } });
    });
  }

  async findDoctorQuestions(user: AuthUserContext) {
    const doctor = await this.getDoctorByUser(user.userId);
    return this.prismaService.questions.findMany({
      where: {
        scope: QuestionScope.DOCTOR,
        doctor_id: doctor.id,
      },
      include: { departments: true },
      orderBy: [{ department_id: 'asc' }, { order: 'asc' }],
    });
  }

  async createDoctorQuestion(user: AuthUserContext, dto: CreateScopedQuestionDto) {
    const doctor = await this.getDoctorByUser(user.userId);
    const nextOrder = await this.nextOrderForDepartment(
      doctor.department_id,
      QuestionScope.DOCTOR,
      doctor.id,
    );
    const answerMode = dto.answer_mode ?? QuestionAnswerMode.YES_NO;
    return this.prismaService.$transaction(async (tx) => {
      const created = await tx.questions.create({
        data: {
          department_id: doctor.department_id,
          hospital_id: doctor.hospital_id,
          doctor_id: doctor.id,
          source_question_id: null,
          scope: QuestionScope.DOCTOR,
          answer_mode: answerMode,
          text: dto.text,
          type: this.resolveType(answerMode),
          is_required: dto.is_required ?? answerMode === QuestionAnswerMode.YES_NO,
          order: dto.order ?? nextOrder,
        },
        include: { departments: true },
      });
      if (answerMode === QuestionAnswerMode.YES_NO) {
        await tx.questionOptions.createMany({
          data: this.yesNoOptions.map((option) => ({
            question_id: created.id,
            text: option.text,
            value: option.value,
            order: option.order,
          })),
        });
      }
      return created;
    });
  }

  async updateDoctorQuestion(
    user: AuthUserContext,
    id: string,
    updateQuestionDto: UpdateScopedQuestionDto,
  ) {
    const doctor = await this.getDoctorByUser(user.userId);
    const findQuestion = await this.prismaService.questions.findUnique({
      where: { id },
      include: { departments: true },
    });
    if (!findQuestion) throw new NotFoundException('Question not found');
    if (
      findQuestion.scope !== QuestionScope.DOCTOR ||
      findQuestion.doctor_id !== doctor.id
    ) {
      throw new NotFoundException('Question not found');
    }
    const answerMode = updateQuestionDto.answer_mode ?? findQuestion.answer_mode;
    const updated = await this.prismaService.questions.update({
      where: { id },
      data: {
        text: updateQuestionDto.text,
        order: updateQuestionDto.order,
        answer_mode: answerMode,
        type: this.resolveType(answerMode),
        is_required: updateQuestionDto.is_required,
      },
    });
    await this.syncQuestionOptions(id, answerMode);
    return updated;
  }

  async removeDoctorQuestion(user: AuthUserContext, id: string) {
    const doctor = await this.getDoctorByUser(user.userId);
    const findQuestion = await this.prismaService.questions.findUnique({
      where: { id },
    });
    if (
      !findQuestion ||
      findQuestion.scope !== QuestionScope.DOCTOR ||
      findQuestion.doctor_id !== doctor.id
    ) {
      throw new NotFoundException('Question not found');
    }
    await this.prismaService.$transaction(async (tx) => {
      await tx.answers.deleteMany({
        where: { question_id: id },
      });
      await tx.questionOptions.deleteMany({
        where: { question_id: id },
      });
      await tx.questions.delete({ where: { id } });
    });
  }
}
