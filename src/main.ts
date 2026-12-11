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
    .setVersion('1.2')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);

  const customJsStr = `
    window.addEventListener('load', function() {
      const badge = document.createElement('div');
      badge.id = 'jwt-session-badge';
      badge.style.cssText = 'position:fixed;top:12px;right:20px;z-index:9999;padding:6px 14px;border-radius:20px;font-family:sans-serif;font-size:12px;font-weight:bold;background:#ffffff;color:#0f172a;border:1px solid #cbd5e1;box-shadow:0 2px 8px rgba(0,0,0,0.25);transition:all 0.3s ease;';
      badge.innerText = '🔒 Sin sesión activa';
      document.body.appendChild(badge);

      let isExpiring = false;

      setInterval(() => {
        try {
          if (isExpiring) return;

          const authData = localStorage.getItem('authorized');
          if (authData) {
            const parsed = JSON.parse(authData);
            const token = parsed?.bearer?.value;
            if (token) {
              const payload = JSON.parse(atob(token.split('.')[1]));
              const nowSec = Math.floor(Date.now() / 1000);
              const remaining = payload.exp ? payload.exp - nowSec : null;

              // 1. Si el tiempo se agotó: esperar 2 segundos antes de mostrar el aviso y recargar
              if (remaining !== null && remaining <= 0) {
                isExpiring = true;
                setTimeout(() => {
                  localStorage.removeItem('authorized');
                  badge.style.background = '#b91c1c';
                  badge.style.color = '#ffffff';
                  badge.style.border = '1px solid #991b1b';
                  badge.innerText = '⛔ Sesión expirada - Cerrando...';
                  setTimeout(() => window.location.reload(), 1200);
                }, 2000);
                return;
              }

              const loginDate = payload.iat
                ? new Date(payload.iat * 1000).toLocaleString('es-PE', {
                    day: '2-digit', month: '2-digit', year: 'numeric',
                    hour: '2-digit', minute: '2-digit', second: '2-digit',
                  })
                : '';

              // 2. Últimos 3 minutos (180 segundos): alerta ámbar con cuenta regresiva
              if (remaining !== null && remaining <= 180) {
                const mins = String(Math.floor(remaining / 60)).padStart(2, '0');
                const secs = String(remaining % 60).padStart(2, '0');
                badge.style.background = '#d97706';
                badge.style.color = '#ffffff';
                badge.style.border = '1px solid #b45309';
                badge.innerText = '⏳ ' + (payload.ecorreo || 'Sesión') + ' (' + (payload.role || '') + ') • Expira en ' + mins + ':' + secs;
                return;
              }

              // 3. Sesión vigente normal (verde)
              badge.style.background = '#15803d';
              badge.style.color = '#ffffff';
              badge.style.border = '1px solid #166534';
              badge.innerText = '🟢 ' + (payload.ecorreo || 'Autenticado') + ' (' + (payload.role || '') + ')' + (loginDate ? ' • ' + loginDate : '');
              return;
            }
          }

          // 4. Sin sesión activa (fondo blanco y texto negro)
          badge.style.background = '#ffffff';
          badge.style.color = '#0f172a';
          badge.style.border = '1px solid #cbd5e1';
          badge.innerText = '🔒 Sin sesión activa';
        } catch (e) {}
      }, 1000);
    });
  `;

SwaggerModule.setup(`${apiPrefix}/docs`, app, document, {
    swaggerOptions: {
      persistAuthorization: true,
      responseInterceptor: (res: any) => {
        if (
          res.url?.includes('/auth/login') &&
          (res.status === 200 || res.status === 201)
        ) {
          const token = res.obj?.data?.access_token ?? res.obj?.access_token;
          if (token) {
            if ((window as any).ui) {
              (window as any).ui.preauthorizeApiKey('bearer', token);
            }
            localStorage.setItem(
              'authorized',
              JSON.stringify({
                bearer: {
                  name: 'bearer',
                  schema: { type: 'http', scheme: 'bearer' },
                  value: token,
                },
              }),
            );
          }
        }
        return res;
      },
    },
    customJsStr,
  });
  
  await app.listen(port);
  logger.log(`🚀 ${storeName} corriendo en: http://localhost:${port}/${apiPrefix}`);
  logger.log(`📚 Documentación Swagger en: http://localhost:${port}/${apiPrefix}/docs`);
}

await bootstrap();
