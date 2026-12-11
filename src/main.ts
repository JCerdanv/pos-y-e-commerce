// src/main.ts

import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter.js';
import type { EnvVars } from './config/env.validation.js';
import { swaggerCustomJsStr } from './config/swagger-custom.js'

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService<EnvVars, true>);

  const apiPrefix = configService.getOrThrow('API_PREFIX', { infer: true });
  const corsOrigin = configService.getOrThrow('CORS_ORIGIN', { infer: true });
  const storeName = configService.getOrThrow('STORE_NAME', { infer: true });
  const port = configService.get('PORT', { infer: true });

  // 1. Prefijo global (ej. /api)
  app.setGlobalPrefix(apiPrefix);

  // 2. CORS
  app.enableCors({
    origin: corsOrigin.split(',').map((origin) => origin.trim()),
    credentials: true,
  });

  // 3. Validación estricta de DTOs
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // 4. Filtro global de excepciones de Prisma (P2002, P2003, P2025)
  const { httpAdapter } = app.get(HttpAdapterHost);
  app.useGlobalFilters(new PrismaExceptionFilter(httpAdapter));

  // 5. Configuración de Swagger con badge de sesión activa
  const swaggerConfig = new DocumentBuilder()
    .setTitle(`${storeName} - API POS & E-commerce`)
    .setDescription(
      'Sistema centralizado de Punto de Venta (POS), Tienda en Línea, Inventario y Logística',
    )
    .setVersion('1.2')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  
  SwaggerModule.setup(`${apiPrefix}/docs`, app, document, {
    swaggerOptions: {
    persistAuthorization: true,
    },
    customJsStr: swaggerCustomJsStr,
  });

  await app.listen(port);
  logger.log(`🚀 ${storeName} corriendo en: http://localhost:${port}/${apiPrefix}`);
  logger.log(`📚 Documentación Swagger en: http://localhost:${port}/${apiPrefix}/docs`);
}

await bootstrap();
