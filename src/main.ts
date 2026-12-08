// src/main.ts

import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter.js';
import type { EnvVars } from './config/env.validation.js';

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
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);

  const customJsStr = `
    window.addEventListener('load', function() {
      const badge = document.createElement('div');
      badge.id = 'jwt-session-badge';
      badge.style.cssText = 'position:fixed;top:12px;right:20px;z-index:9999;padding:6px 14px;border-radius:20px;font-family:sans-serif;font-size:12px;font-weight:bold;background:#1e293b;color:#f8fafc;box-shadow:0 2px 8px rgba(0,0,0,0.2);';
      badge.innerText = '🔒 Sin sesión activa';
      document.body.appendChild(badge);

      setInterval(() => {
        try {
          const authData = localStorage.getItem('authorized');
          if (authData) {
            const parsed = JSON.parse(authData);
            const token = parsed?.bearer?.value;
            if (token) {
              const payload = JSON.parse(atob(token.split('.')[1]));
              badge.style.background = '#15803d';
              badge.innerText = '🟢 ' + (payload.ecorreo || 'Autenticado') + ' (' + (payload.role || '') + ')';
              return;
            }
          }
          badge.style.background = '#1e293b';
          badge.innerText = '🔒 Sin sesión activa';
        } catch (e) {}
      }, 1500);
    });
  `;

  SwaggerModule.setup(`${apiPrefix}/docs`, app, document, {
    swaggerOptions: {
      persistAuthorization: true,
    },
    customJsStr,
  });

  await app.listen(port);
  logger.log(`🚀 ${storeName} corriendo en: http://localhost:${port}/${apiPrefix}`);
  logger.log(`📚 Documentación Swagger en: http://localhost:${port}/${apiPrefix}/docs`);
}

await bootstrap();
