// src/users/dto/create-staff.dto.ts

import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsString,
  Matches,
  MinLength,
} from 'class-validator';
import { Role } from '../../../generated/prisma/client.js';

export class CreateStaffDto {
  @ApiProperty({ example: 'cajero2@tienda.com' })
  @IsEmail({}, { message: 'Debe ingresar un correo electrónico válido' })
  ecorreo: string;

  @ApiProperty({ example: '+51912345678' })
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/, {
    message: 'Formato de celular inválido (ej. +51912345678)',
  })
  phone: string;

  @ApiProperty({ example: 'Password123!' })
  @IsString()
  @MinLength(6)
  password: string;

  @ApiProperty({ example: 'Jorge Ramírez' })
  @IsString()
  @IsNotEmpty()
  fullName: string;

  @ApiProperty({ enum: [Role.ADMIN, Role.CASHIER], example: Role.CASHIER })
  @IsEnum([Role.ADMIN, Role.CASHIER], {
    message: 'El rol del personal solo puede ser ADMIN o CASHIER',
  })
  role: Role;
}
