// src/catalog/dto/create-product.dto.ts

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

export class CreateProductDto {
  @ApiProperty({ example: 'uuid-de-la-categoria' })
  @IsUUID('4', { message: 'Debe proporcionar un categoryId válido' })
  categoryId: string;

  @ApiProperty({ example: 'NET-001' })
  @IsString()
  @IsNotEmpty()
  sku: string;

  @ApiProperty({ example: 'Router Wi-Fi 6 Dual Band AX1800' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({ example: 'Cobertura hasta 150m2, 4 antenas de alta ganancia' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    example: 140.0,
    description: 'Costo de adquisición (Privado: nunca se muestra en vitrina pública)',
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  purchaseCost: number;

  @ApiProperty({ example: 239.9, description: 'Precio de venta al público' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  salePrice: number;

  @ApiProperty({ example: 15 })
  @IsInt()
  @Min(0)
  stock: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
