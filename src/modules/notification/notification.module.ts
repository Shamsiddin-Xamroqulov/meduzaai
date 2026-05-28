import { Module } from '@nestjs/common';
import { NotificationService } from './notification.service';
import { NotificationController } from './notification.controller';
import { PrismaModule } from 'providers/prisma/prisma.module';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';

@Module({
  imports: [PrismaModule, JwtModule.register({})],
  controllers: [NotificationController],
  providers: [NotificationService, JwtAuthGuard, RolesGuard],
})
export class NotificationModule {}




