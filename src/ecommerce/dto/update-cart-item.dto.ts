// src/ecommerce/dto/update-cart-item.dto.ts

import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

export class UpdateCartItemDto {
  @ApiProperty({ example: 3 })
  @IsInt()
  @Min(1, { message: 'La cantidad mínima debe ser 1' })
  quantity: number;
}
