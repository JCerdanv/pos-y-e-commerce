// src/users/dto/register-customer.dto.ts

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MinLength,
} from 'class-validator';

export class RegisterCustomerDto {
  @ApiProperty({ example: 'nuevo.cliente@correo.com' })
  @IsEmail({}, { message: 'Debe ingresar un correo electrónico válido' })
  ecorreo: string;

  @ApiProperty({
    example: '+51987654321',
    description: 'Número de celular con código de país (ej. +51912345678)',
  })
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/, {
    message: 'Formato de celular inválido (use formato internacional, ej. +51987654321)',
  })
  phone: string;

  @ApiProperty({ example: 'Password123!' })
  @IsString()
  @MinLength(6, { message: 'La contraseña debe tener al menos 6 caracteres' })
  password: string;

  @ApiProperty({ example: 'María Fernanda López' })
  @IsString()
  @IsNotEmpty({ message: 'El nombre completo es obligatorio' })
  fullName: string;

  @ApiPropertyOptional({ example: 'Av. Arequipa 2450, Dpto 301' })
  @IsOptional()
  @IsString()
  addressLine?: string;

  @ApiPropertyOptional({ example: 'Lince' })
  @IsOptional()
  @IsString()
  district?: string;

  @ApiPropertyOptional({ example: 'A dos cuadras del parque Castilla' })
  @IsOptional()
  @IsString()
  reference?: string;
}
