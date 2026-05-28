import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from 'providers/prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';

@Module({
  imports: [JwtModule.register({}), PrismaModule, AuditModule],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard],
})
export class AuthModule {}
