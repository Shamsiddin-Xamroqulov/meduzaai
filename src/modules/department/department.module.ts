import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { DepartmentService } from './department.service';
import { DepartmentController } from './department.controller';
import { PrismaService } from 'providers/prisma/prisma.service';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';

@Module({
  imports: [JwtModule.register({})],
  controllers: [DepartmentController],
  providers: [DepartmentService, PrismaService, JwtAuthGuard, RolesGuard],
})
export class DepartmentModule {}
