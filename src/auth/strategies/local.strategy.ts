// src/auth/strategies/local.strategy.ts

import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Request } from 'express';
import { Strategy } from 'passport-local';
import { AuthService } from '../auth.service.js';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly authService: AuthService) {
    // review: Habilita passReqToCallback para aceptar identifier, ecorreo o phone en el body
    // Mantiene identifier como campo principal de Passport Local
    super({
      usernameField: 'identifier',
      // passReqToCallback: true,
    });
  }
    // review: Normaliza el body antes de que Passport valide, aceptando identifier, ecorreo o phone
  authenticate(req: Request, options?: any) {
    if (req.body && !req.body.identifier) {
      req.body.identifier = req.body.ecorreo || req.body.phone;
    }
    return super.authenticate(req, options);
  }

  async validate(identifier: string, password: string): Promise<any> {
    const user = await this.authService.validateUser(identifier, password);
    if (!user) {
      throw new UnauthorizedException('Credenciales inválidas o cuenta inactiva');
    }
    return user;
  }
}
