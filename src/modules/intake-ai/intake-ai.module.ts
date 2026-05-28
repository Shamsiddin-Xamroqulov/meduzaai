import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaService } from 'providers/prisma/prisma.service';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { IntakeAiController } from './intake-ai.controller';
import { IntakeAiService } from './intake-ai.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [IntakeAiController],
  providers: [IntakeAiService, PrismaService, JwtAuthGuard, RolesGuard],
})
export class IntakeAiModule {}
