import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { PrismaService } from 'providers/prisma/prisma.service';

@Injectable()
export class CategoryService {
  constructor(private readonly prismaService: PrismaService) {}

  async create(dto: CreateCategoryDto) {
    const exist = await this.prismaService.categories.findUnique({
      where: { name: dto.name },
    });
    if (exist) throw new ConflictException('Category already exist');
    const category = await this.prismaService.categories.create({ data: dto });
    return category;
  }

  async findAll() {
    return this.prismaService.categories.findMany();
  }

  async findOne(id: string) {
    const category = await this.prismaService.categories.findUnique({
      where: { id },
    });
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  async update(id: string, dto: UpdateCategoryDto) {
    await this.findOne(id);
    return this.prismaService.categories.update({ where: { id }, data: dto });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prismaService.categories.delete({ where: { id } });
  }
}
