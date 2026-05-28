import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { CloudinaryModule } from 'providers/cloudinary/cloudinary.module';
import { PrismaModule } from 'providers/prisma/prisma.module';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { NewsController } from './news.controller';
import { NewsService } from './news.service';

@Module({
  imports: [PrismaModule, JwtModule.register({}), CloudinaryModule],
  controllers: [NewsController],
  providers: [NewsService, JwtAuthGuard, RolesGuard],
})
export class NewsModule {}
