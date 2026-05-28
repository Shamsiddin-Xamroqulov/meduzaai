import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreatePotientDto } from './dto/create-potient.dto';
import { UpdatePotientDto } from './dto/update-potient.dto';
import { PrismaService } from 'providers/prisma/prisma.service';

@Injectable()
export class PotientService {
  constructor(private readonly prismaService: PrismaService) {}

  async create(createPotientDto: CreatePotientDto) {
    const exists = await this.prismaService.patients.findUnique({
      where: { phone_number: createPotientDto.phone_number },
    });
    if (exists) throw new ConflictException('Potient already exist');
    const hospital = await this.prismaService.hospitals.findUnique({
      where: { id: createPotientDto.hospital_id },
    });
    if (!hospital) throw new NotFoundException('Hospital not found');
    const createdPotient = await this.prismaService.patients.create({
      data: createPotientDto,
    });
    return createdPotient;
  }

  async findAll() {
    return this.prismaService.patients.findMany({
      include: { hospital: true },
    });
  }

  async findOne(id: string) {
    const findPotient = await this.prismaService.patients.findUnique({
      where: { id },
      include: { hospital: true },
    });
    if (!findPotient) throw new NotFoundException('Potient not found');
    return findPotient;
  }

  async update(id: string, updatePotientDto: UpdatePotientDto) {
    await this.findOne(id);
    return this.prismaService.patients.update({
      where: { id },
      data: updatePotientDto,
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prismaService.patients.delete({ where: { id } });
  }
}
