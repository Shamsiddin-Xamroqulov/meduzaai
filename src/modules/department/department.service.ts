import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';
import { PrismaService } from 'providers/prisma/prisma.service';

@Injectable()
export class DepartmentService {
  constructor(private readonly prismaService: PrismaService) { }

  async create(dto: CreateDepartmentDto) {
    const hospitalId = dto.hospital_id ?? null;
    const resolvedHospitalId =
      hospitalId ??
      (await this.prismaService.hospitals.findFirst({
        orderBy: { created_at: 'asc' },
        select: { id: true },
      }))?.id;
    if (!resolvedHospitalId) throw new NotFoundException('Hospital not found');
    const exists = await this.prismaService.departments.findUnique({
      where: { name_hospital_id: { name: dto.name, hospital_id: resolvedHospitalId } },
    });
    if (exists) throw new ConflictException('Department already exist');
    const hospital = await this.prismaService.hospitals.findUnique({ where: { id: resolvedHospitalId } });
    if (!hospital) throw new NotFoundException("Hospital not found")
    const createdDepartment = await this.prismaService.departments.create({
      data: {
        name: dto.name,
        hospital_id: resolvedHospitalId,
      },
    });
    return createdDepartment;
  }

  async findAll() {
    return this.prismaService.departments.findMany({ include: { hospital: true, questions: true } });
  }

  async findOne(id: string) {
    const department = await this.prismaService.departments.findUnique({ where: { id }, include: { hospital: true, questions: true } });
    if (!department) throw new NotFoundException('Department not found');
    return department;
  }

  async update(id: string, dto: UpdateDepartmentDto) {
    await this.findOne(id);
    const { ai_system_prompt: _ignored, ...data } = dto;
    return this.prismaService.departments.update({ where: { id }, data });
  }

  async updateAiSystemPrompt(id: string, ai_system_prompt: string | null) {
    await this.findOne(id);
    const trimmed = ai_system_prompt?.trim() ?? '';
    return this.prismaService.departments.update({
      where: { id },
      data: { ai_system_prompt: trimmed || null },
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prismaService.departments.delete({ where: { id } });
  }
}
