import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { NewsArticle, Prisma } from '@prisma/client';
import { CloudinaryService } from 'providers/cloudinary/cloudinary.service';
import { PrismaService } from 'providers/prisma/prisma.service';
import { CreateNewsArticleDto, UpdateNewsArticleDto } from './dto/create-news-article.dto';
import type { AuthUserContext } from '../../common/auth/auth-user-context';

type NewsRow = NewsArticle & { department?: { name: string } | null };

type UploadedImageFile = { buffer: Buffer; mimetype: string };

export type NewsArticleApi = {
  id: string;
  title: string;
  summary: string;
  content: string;
  category: string;
  specialty: string;
  departmentId: string | null;
  departmentName: string | null;
  imageUrl: string;
  source: string;
  tags: string[];
  isNew: boolean;
  readTime: string;
  publishedAt: string;
};

@Injectable()
export class NewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  private toApi(row: NewsRow): NewsArticleApi {
    return {
      id: row.id,
      title: row.title,
      summary: row.summary,
      content: row.content,
      category: row.category,
      specialty: row.specialty,
      departmentId: row.department_id,
      departmentName: row.department?.name ?? null,
      imageUrl: row.image_url ?? '',
      source: row.source ?? '',
      tags: row.tags ?? [],
      isNew: row.is_new,
      readTime: `${row.read_minutes} min`,
      publishedAt: row.published_at.toISOString().slice(0, 10),
    };
  }

  async findAll(
    actor: AuthUserContext,
    query: { specialty?: string; departmentId?: string },
  ): Promise<NewsArticleApi[]> {
    const parts: Prisma.NewsArticleWhereInput[] = [];
    if (query.specialty?.trim()) {
      parts.push({
        specialty: { equals: query.specialty.trim(), mode: 'insensitive' },
      });
    }

    if (actor.role === 'DOCTOR') {
      const doctor = await this.prisma.doctors.findUnique({
        where: { user_id: actor.userId },
        select: { department_id: true },
      });
      const deptId = doctor?.department_id;
      if (deptId) {
        parts.push({
          OR: [{ department_id: deptId }, { department_id: null }],
        });
      } else {
        parts.push({ department_id: null });
      }
    } else if (actor.role === 'HOSPITAL_ADMIN' && actor.hospitalId) {
      parts.push({
        OR: [
          { department_id: null },
          { department: { hospital_id: actor.hospitalId } },
        ],
      });
      if (query.departmentId?.trim()) {
        parts.push({
          OR: [{ department_id: query.departmentId.trim() }, { department_id: null }],
        });
      }
    } else if (query.departmentId?.trim()) {
      parts.push({
        OR: [{ department_id: query.departmentId.trim() }, { department_id: null }],
      });
    }

    const where = parts.length === 0 ? undefined : { AND: parts };
    const rows = await this.prisma.newsArticle.findMany({
      where,
      include: { department: true },
      orderBy: { published_at: 'desc' },
    });
    return rows.map((r) => this.toApi(r as NewsRow));
  }

  async findOne(id: string): Promise<NewsArticleApi> {
    const row = await this.prisma.newsArticle.findUnique({
      where: { id },
      include: { department: true },
    });
    if (!row) throw new NotFoundException('News article not found');
    return this.toApi(row as NewsRow);
  }

  async uploadCoverImage(file: UploadedImageFile | undefined): Promise<{ imageUrl: string; publicId: string }> {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Rasm fayli talab qilinadi');
    }
    const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
    if (!allowed.has(file.mimetype)) {
      throw new BadRequestException('Faqat JPEG, PNG, WebP yoki GIF ruxsat etilgan');
    }
    const publicId = `news_${randomUUID().replace(/-/g, '')}`;
    const dataUri = `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
    const result = await this.cloudinary.createImage({
      file: dataUri,
      publicId,
      folder: 'medcore/news',
    });
    return { imageUrl: result.secureUrl, publicId: result.publicId };
  }

  private async resolveDepartment(
    departmentIdRaw: string | null | undefined,
  ): Promise<{ id: string; name: string } | null> {
    const trimmed = departmentIdRaw?.trim();
    if (!trimmed) return null;
    const dep = await this.prisma.departments.findUnique({ where: { id: trimmed } });
    if (!dep) throw new BadRequestException('Department not found');
    return { id: dep.id, name: dep.name };
  }

  async create(dto: CreateNewsArticleDto): Promise<NewsArticleApi> {
    const dep = await this.resolveDepartment(dto.department_id);
    const department_id = dep?.id ?? null;
    const specialty = dep ? dep.name : dto.specialty.trim();
    const row = await this.prisma.newsArticle.create({
      data: {
        title: dto.title.trim(),
        summary: dto.summary.trim(),
        content: dto.content.trim(),
        category: dto.category.trim(),
        specialty,
        department_id,
        image_url: dto.image_url?.trim() || null,
        source: dto.source?.trim() || null,
        tags: dto.tags ?? [],
        is_new: dto.is_new ?? true,
        read_minutes: dto.read_minutes ?? 5,
      },
      include: { department: true },
    });
    return this.toApi(row as NewsRow);
  }

  async update(id: string, dto: UpdateNewsArticleDto): Promise<NewsArticleApi> {
    await this.findOne(id);
    const data: Prisma.NewsArticleUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.summary !== undefined) data.summary = dto.summary.trim();
    if (dto.content !== undefined) data.content = dto.content.trim();
    if (dto.category !== undefined) data.category = dto.category.trim();
    if (dto.specialty !== undefined) data.specialty = dto.specialty.trim();
    if (dto.image_url !== undefined) data.image_url = dto.image_url?.trim() || null;
    if (dto.source !== undefined) data.source = dto.source?.trim() || null;
    if (dto.tags !== undefined) data.tags = dto.tags;
    if (dto.is_new !== undefined) data.is_new = dto.is_new;
    if (dto.read_minutes !== undefined) data.read_minutes = dto.read_minutes;
    if (dto.published_at !== undefined) {
      const d = new Date(dto.published_at);
      if (!Number.isNaN(d.getTime())) data.published_at = d;
    }
    if (dto.department_id !== undefined) {
      const dep = await this.resolveDepartment(dto.department_id);
      if (dep) {
        data.department = { connect: { id: dep.id } };
        data.specialty = dep.name;
      } else {
        data.department = { disconnect: true };
      }
    }
    const row = await this.prisma.newsArticle.update({
      where: { id },
      data,
      include: { department: true },
    });
    return this.toApi(row as NewsRow);
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);
    await this.prisma.newsArticle.delete({ where: { id } });
  }
}
