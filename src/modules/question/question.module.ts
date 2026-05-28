import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { QuestionService } from './question.service';
import { QuestionController } from './question.controller';
import { PrismaService } from 'providers/prisma/prisma.service';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';

@Module({
  imports: [JwtModule.register({})],
  controllers: [QuestionController],
  providers: [QuestionService, PrismaService, JwtAuthGuard, RolesGuard],
  exports: [QuestionService],
})
export class QuestionModule {}
