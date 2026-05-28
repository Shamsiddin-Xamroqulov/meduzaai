import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateAnswerDto } from './dto/create-answer.dto';
import { UpdateAnswerDto } from './dto/update-answer.dto';
import { PrismaService } from 'providers/prisma/prisma.service';

@Injectable()
export class AnswerService {
  constructor(private readonly prismaService: PrismaService) {}

  async create(dto: CreateAnswerDto) {
    const exists = await this.prismaService.answers.findFirst({
      where: {
        patient_response_id: dto.patient_response_id,
        question_id: dto.question_id,
      },
    });

    if (exists) throw new ConflictException('Answer already exists');

    const patientResponse =
      await this.prismaService.patientResponse.findUnique({
        where: { id: dto.patient_response_id },
      });

    if (!patientResponse)
      throw new NotFoundException('Patient response not found');

    const question = await this.prismaService.questions.findUnique({
      where: { id: dto.question_id },
    });

    if (!question) throw new NotFoundException('Question not found');

    return await this.prismaService.answers.create({
      data: {
        patient_response_id: dto.patient_response_id,
        question_id: dto.question_id,
        answer_text: dto.answer_text,
        answer_json: dto.answer_json,
      },
    });
  }

  async findAll() {
    return await this.prismaService.answers.findMany({
      include: {
        patient_response: true,
        question: true,
      },
    });
  }

  async findOne(id: string) {
    const answer = await this.prismaService.answers.findUnique({
      where: { id },
      include: {
        patient_response: true,
        question: true,
      },
    });

    if (!answer) throw new NotFoundException('Answer not found');

    return answer;
  }

  async update(id: string, dto: UpdateAnswerDto) {
    await this.findOne(id);

    return await this.prismaService.answers.update({
      where: { id },
      data: dto,
    });
  }

  async remove(id: string) {
    await this.findOne(id);

    return await this.prismaService.answers.delete({
      where: { id },
    });
  }
}
