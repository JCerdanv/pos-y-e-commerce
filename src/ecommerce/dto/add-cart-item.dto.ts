// src/ecommerce/dto/add-cart-item.dto.ts

import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsUUID, Min } from 'class-validator';

export class AddCartItemDto {
  @ApiProperty({ example: 'uuid-del-producto' })
  @IsUUID('4', { message: 'Debe proporcionar un productId válido' })
  productId: string;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1, { message: 'La cantidad mínima a agregar es 1' })
  quantity: number;
}
