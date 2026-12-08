// src/catalog/dto/create-category.dto.ts

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'Redes y Conectividad (NET)' })
  @IsString()
  @IsNotEmpty({ message: 'El nombre de la categoría es obligatorio' })
  name: string;

  @ApiPropertyOptional({ example: 'Routers, repetidores Wi-Fi y cables de red' })
  @IsOptional()
  @IsString()
  description?: string;
}
