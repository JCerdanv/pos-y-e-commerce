// src/auth/dto/login.dto.ts

import { ApiHideProperty, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MinLength } from 'class-validator';

export class LoginDto {
  // review: Se oculta en Swagger para no confundir al usuario, pero se mantiene para compatibilidad interna con Passport
  @ApiHideProperty()
  @IsOptional()
  @IsString()
  identifier?: string;

  @ApiPropertyOptional({
    example: 'cliente@correo.com',
    description: 'Correo electrónico registrado (opcional si ingresa con phone)',
  })
  @IsOptional()
  // review: Permite enviar directamente ecorreo sin provocar rechazo por forbidNonWhitelisted
  @IsString()
  ecorreo?: string;
 
  @ApiPropertyOptional({
    example: '+51999555666',
    description: 'Número de celular registrado (opcional si ingresa con ecorreo)',
  })
  // review: Permite enviar directamente phone sin provocar rechazo por forbidNonWhitelisted
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty({
    example: 'Pass789!',
    description: 'Contraseña del usuario',
  })
  @IsString()
  @MinLength(6, { message: 'La contraseña debe tener al menos 6 caracteres' })
  password: string;
}
