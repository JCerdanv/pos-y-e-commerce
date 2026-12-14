// src/auth/auth.service.ts

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { hash, compare } from 'bcryptjs';
import type { EnvVars } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<EnvVars, true>,
  ) {}

  async hashPassword(plainPassword: string): Promise<string> {
    const saltRounds = this.configService.get('BCRYPT_SALT_ROUNDS', { infer: true });
    return hash(plainPassword, saltRounds);
  }

  async validateUser(identifier: string, plainPassword: string) {
    const normalized = identifier.trim();

    const user = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        isActive: true,
        OR: [
          { ecorreo: normalized.toLowerCase() },
          { phone: normalized },
        ],
      },
    });

    if (!user) return null;

    const isPasswordValid = await compare(plainPassword, user.password);
    if (!isPasswordValid) return null;

    // const { password, ...result } = user;
    const { password: _password, ...result } = user;
    return result;
  }

  async login(user: {
    id: string;
    ecorreo: string;
    phone: string;
    fullName: string;
    role: string;
  }) {
    const payload = {
      sub: user.id,
      ecorreo: user.ecorreo,
      role: user.role,
    };

    return {
      access_token: this.jwtService.sign(payload),
      user: {
        id: user.id,
        ecorreo: user.ecorreo,
        phone: user.phone,
        fullName: user.fullName,
        role: user.role,
      },
    };
  }
}