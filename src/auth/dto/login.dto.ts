// src/auth/dto/login.dto.ts

import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({
    example: 'admin@tienda.com',
    description: 'Correo electrónico (ecorreo) o número de celular registrado',
  })
  @IsString()
  @IsNotEmpty({ message: 'Debe ingresar su correo o número de celular' })
  identifier: string;

  @ApiProperty({
    example: 'Password123!',
    description: 'Contraseña del usuario',
  })
  @IsString()
  @MinLength(6, { message: 'La contraseña debe tener al menos 6 caracteres' })
  password: string;
}