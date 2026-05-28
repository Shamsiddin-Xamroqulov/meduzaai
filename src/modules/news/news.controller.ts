import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { Roles } from '../../common/auth/roles.decorator';
import type { AuthUserContext } from '../../common/auth/auth-user-context';
import { NewsService } from './news.service';
import { CreateNewsArticleDto, UpdateNewsArticleDto } from './dto/create-news-article.dto';

type UploadedImageFile = { buffer: Buffer; mimetype: string };

@ApiTags('News')
@Controller('news')
export class NewsController {
  constructor(private readonly newsService: NewsService) {}

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN', 'DOCTOR')
  @HttpCode(200)
  @ApiOperation({ summary: 'Yangiliklar ro‘yxati (JWT roli bo‘yicha filtr; ixtiyoriy qidiruv)' })
  @ApiQuery({ name: 'specialty', required: false })
  @ApiQuery({ name: 'departmentId', required: false, description: 'Super admin / HA filtri (UUID)' })
  @ApiResponse({ status: 200 })
  findAll(
    @Req() req: Request & { user?: AuthUserContext },
    @Query('specialty') specialty?: string,
    @Query('departmentId') departmentId?: string,
  ) {
    return this.newsService.findAll(req.user!, { specialty, departmentId });
  }

  @Post('upload-image')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN')
  @HttpCode(201)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 6 * 1024 * 1024 },
    }),
  )
  @ApiOperation({ summary: 'Yangilik rasmini Cloudinary ga yuklash (faqat super admin)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @ApiResponse({ status: 201, description: '{ imageUrl, publicId }' })
  uploadNewsImage(@UploadedFile() file: UploadedImageFile) {
    return this.newsService.uploadCoverImage(file);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN', 'DOCTOR')
  @HttpCode(200)
  @ApiOperation({ summary: 'Bitta yangilik' })
  @ApiParam({ name: 'id', format: 'uuid' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.newsService.findOne(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN')
  @HttpCode(201)
  @ApiOperation({ summary: 'Yangi yangilik (faqat super admin)' })
  @ApiBody({ type: CreateNewsArticleDto })
  create(@Body() dto: CreateNewsArticleDto) {
    return this.newsService.create(dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Yangilikni yangilash' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateNewsArticleDto })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateNewsArticleDto) {
    return this.newsService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN')
  @HttpCode(204)
  @ApiOperation({ summary: 'Yangilikni o‘chirish' })
  @ApiParam({ name: 'id', format: 'uuid' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.newsService.remove(id);
  }
}
