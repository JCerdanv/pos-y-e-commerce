// src/auth/auth.controller.ts

import { Body, Controller, Get, Post, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';

@ApiTags('Autenticación')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @UseGuards(AuthGuard('local'))
  @Post('login')
  @ApiOperation({ summary: '[PÚBLICO] Iniciar sesión con correo electrónico o celular' })
  // review: Muestra ejemplos limpios en Swagger (por correo o por celular) sin exponer campos internos
  @ApiBody({
    type: LoginDto,
    examples: {
      conCorreo: {
        summary: 'Ingresar con Correo Electrónico',
        value: {
          ecorreo: 'cliente@correo.com',
          password: 'Pass333!',
        },
      },
      conCelular: {
        summary: 'Ingresar con Celular',
        value: {
          phone: '+51999555666',
          password: 'Pass333!',
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Login exitoso, retorna el token JWT' })
  @ApiResponse({ status: 401, description: 'Credenciales inválidas' })
  async login(@Body() _loginDto: LoginDto, @Request() req: any) {
    return this.authService.login(req.user);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('profile')
  @ApiOperation({ summary: '[ADMIN, CASHIER, CUSTOMER] Obtener perfil del usuario autenticado' })
  getProfile(@CurrentUser() user: any) {
    return user;
  }
}
