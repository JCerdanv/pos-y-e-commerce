// src/app.service.ts

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvVars } from './config/env.validation.js';

@Injectable()
export class AppService {
  constructor(private readonly configService: ConfigService<EnvVars, true>) {}

  getInfo() {
    return {
      status: 'ok',
      store: this.configService.getOrThrow('STORE_NAME', { infer: true }),
      taxRate: this.configService.getOrThrow('TAX_RATE', { infer: true }),
      environment: this.configService.get('NODE_ENV', { infer: true }),
      timestamp: new Date().toISOString(),
    };
  }
}
