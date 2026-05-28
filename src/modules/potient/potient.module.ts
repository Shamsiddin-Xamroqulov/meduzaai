import { Module } from '@nestjs/common';
import { PotientService } from './potient.service';
import { PotientController } from './potient.controller';
import { PrismaService } from 'providers/prisma/prisma.service';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';

@Module({
  imports: [JwtModule.register({})],
  controllers: [PotientController],
  providers: [PotientService, PrismaService, JwtAuthGuard, RolesGuard],
})
export class PotientsModule {}
