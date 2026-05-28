import { Injectable, NotFoundException } from '@nestjs/common';
import { CreatePriorityDto } from './dto/create-priority.dto';
import { UpdatePriorityDto } from './dto/update-priority.dto';
import { PrismaService } from 'providers/prisma/prisma.service';

@Injectable()
export class PriorityService {
  constructor(private readonly prismaService: PrismaService) {}

  async create(createPriorityDto: CreatePriorityDto) {
    const priority = await this.prismaService.priorities.create({
      data: {
        name: createPriorityDto.name,
      },
    });

    return priority;
  }

  async findAll() {
    return this.prismaService.priorities.findMany();
  }

  async findOne(id: string) {
    const priority = await this.prismaService.priorities.findUnique({
      where: { id },
    });

    if (!priority) {
      throw new NotFoundException('Priority not found');
    }
    return priority;
  }

  async update(id: string, updatePriorityDto: UpdatePriorityDto) {
    const existing = await this.prismaService.priorities.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException('Priority not found');
    }

    return this.prismaService.priorities.update({
      where: { id },
      data: {
        ...updatePriorityDto,
      },
    });
  }

  async remove(id: string) {
    const existing = await this.prismaService.priorities.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException('Priority not found');
    }

    return this.prismaService.priorities.delete({
      where: { id },
    });
  }
}
