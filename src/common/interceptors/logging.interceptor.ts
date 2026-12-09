// src/common/interceptors/logging.interceptor.ts
// (Con persistencia en audit_logs y normalización IPv4)

import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  constructor(private readonly prisma: PrismaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const { method, originalUrl, headers } = req;
    const inicio = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          const duracion = Date.now() - inicio;
          this.logger.log(`${method} ${originalUrl} -> ${res.statusCode} (${duracion}ms)`);

          if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
            this.prisma.auditLog
              .create({
                data: {
                  userId: req.user?.id ?? null,
                  method,
                  url: originalUrl,
                  statusCode: res.statusCode,
                  durationMs: duracion,
                  ip: this.normalizeIpv4(req),
                  userAgent: headers['user-agent'] ?? null,
                },
              })
              .catch((err: unknown) => this.logger.error('Error guardando log en BD', err));
          }
        },
        error: (err: any) => {
          const duracion = Date.now() - inicio;
          const status = err?.status ?? 500;
          this.logger.error(`${method} ${originalUrl} -> ${status} (${duracion}ms)`);

          this.prisma.auditLog
            .create({
              data: {
                userId: req.user?.id ?? null,
                method,
                url: originalUrl,
                statusCode: status,
                durationMs: duracion,
                ip: this.normalizeIpv4(req),
                userAgent: headers['user-agent'] ?? null,
              },
            })
            .catch((e: unknown) => this.logger.error('Error guardando log de error en BD', e));
        },
      }),
    );
  }

  private normalizeIpv4(req: any): string | null {
    const forwarded = req.headers?.['x-forwarded-for'];
    const rawIp =
      (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : null) ||
      req.ip ||
      req.socket?.remoteAddress ||
      null;

    if (!rawIp) return null;
    if (rawIp === '::1') return '127.0.0.1';
    if (rawIp.startsWith('::ffff:')) return rawIp.replace('::ffff:', '');
    return rawIp;
  }
}
