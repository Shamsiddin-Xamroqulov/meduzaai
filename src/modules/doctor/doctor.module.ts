import { Module } from '@nestjs/common';
import { DoctorService } from './doctor.service';
import { PrismaService } from 'providers/prisma/prisma.service';
import { DoctorController } from './doctor.controller';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { QuestionModule } from '../question/question.module';
import { CloudinaryModule } from '../../../providers/cloudinary/cloudinary.module';
import { TelegramModule } from '../telegram/telegram.module';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [JwtModule.register({}), QuestionModule, CloudinaryModule, TelegramModule, AuditModule],
  controllers: [DoctorController],
  providers: [DoctorService, PrismaService, JwtAuthGuard, RolesGuard],
  exports: [DoctorService]
})
export class DoctorModule {}
