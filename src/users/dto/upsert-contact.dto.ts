// src/users/dto/upsert-contact.dto.ts

import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, Matches } from 'class-validator';

export class UpsertContactDto {
  @ApiPropertyOptional({ example: 'cliente.pos@correo.com' })
  @IsOptional()
  @IsEmail()
  ecorreo?: string;

  @ApiPropertyOptional({ example: '+51912345678' })
  @IsOptional()
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/, { message: 'Formato de celular inválido' })
  phone?: string;
}
