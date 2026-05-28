import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from 'providers/prisma/prisma.module';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { DepartmentChatController } from './department-chat.controller';
import { DepartmentChatService } from './department-chat.service';
import { DepartmentChatGateway } from './department-chat.gateway';

@Module({
  imports: [PrismaModule, JwtModule.register({})],
  controllers: [DepartmentChatController],
  providers: [
    DepartmentChatService,
    DepartmentChatGateway,
    JwtAuthGuard,
    RolesGuard,
  ],
  exports: [DepartmentChatService],
})
export class DepartmentChatModule {}
