import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { resolve } from 'path';
import { PrismaModule } from '../providers/prisma/prisma.module';
import { AdminModule } from './modules/admin/admin.module';
import { HospitalModule } from './modules/hospital/hospital.module';
import { DoctorModule } from './modules/doctor/doctor.module';
import { PotientsModule } from './modules/potient/potient.module';
import { QuestionModule } from './modules/question/question.module';
import { DepartmentModule } from './modules/department/department.module';
import { AnswerModule } from './modules/answer/answer.module';
import { AuthModule } from './modules/auth/auth.module';
import { CategoryModule } from './modules/category/category.module';
import { PriorityModule } from './modules/priority/priority.module';
import { NotificationModule } from './modules/notification/notification.module';
import { AuditModule } from './modules/audit/audit.module';
import { UsersModule } from './modules/users/users.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { PatientResponseModule } from './modules/patient_response/patient_response.module';
import { PublicCheckinController } from './public-checkin.controller';
import { TelegramModule } from './modules/telegram/telegram.module';
import { RealtimeModule } from './common/realtime/realtime.module';
import { IntakeAiModule } from './modules/intake-ai/intake-ai.module';
import { NewsModule } from './modules/news/news.module';
import { DepartmentChatModule } from './modules/department-chat/department-chat.module';

@Module({
  controllers: [PublicCheckinController],
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env'
    }),
    PrismaModule,
    AdminModule,
    HospitalModule,
    DoctorModule,
    PotientsModule,
    QuestionModule,
    DepartmentModule,
    AnswerModule,
    AuthModule,
    CategoryModule,
    PriorityModule,
    AuditModule,
    NotificationModule,
    UsersModule,
    AnalyticsModule,
    PatientResponseModule,
    TelegramModule,
    RealtimeModule,
    IntakeAiModule,
    NewsModule,
    DepartmentChatModule,
  ],
})
export class AppModule { }
