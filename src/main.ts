import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { RequestMethod, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express';
import { config as dotenvConfig } from 'dotenv';
import { resolve } from 'path';

dotenvConfig({ path: resolve(process.cwd(), '.env') });

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const PORT = process.env.PORT ?? 4000;

  /** Honor X-Forwarded-For / X-Real-IP from nginx when resolving client IP (audit logs, auth). */
  const httpServer = app.getHttpAdapter().getInstance();
  httpServer.set('trust proxy', 1);

  app.setGlobalPrefix('api', {
    exclude: [
      {
        path: 'h/:hospitalId/:departmentSlug/d/:doctorId',
        method: RequestMethod.GET,
      },
    ],
  });
  app.use(cookieParser());
  app.use(json({ limit: '10mb' }));
  app.use(urlencoded({ extended: true, limit: '10mb' }));
  app.enableCors({
    origin: (origin, callback) => {
      const allowed = [
        "http://meduzaai.uz",
        "https://meduzaai.uz",
      ];

      if (!origin || allowed.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('CORS blocked'));
      }
    },
    credentials: true,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Client-Public-Ip'],
    optionsSuccessStatus: 204, // 🔥 MUHIM
  });

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  const config = new DocumentBuilder()
    .setTitle('meduza.ai REST-API')
    .setDescription("The Powered by Og'abek | Shamsiddin")
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(PORT, '0.0.0.0');
  console.log(`Server is running on http://localhost:${PORT}`);
}

bootstrap();
