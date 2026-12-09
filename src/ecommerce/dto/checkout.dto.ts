// src/ecommerce/dto/checkout.dto.ts

import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';

export class CheckoutDto {
  @ApiPropertyOptional({
    example: 'uuid-de-direccion',
    description: 'Si no se envía, el sistema usa la dirección marcada como isDefault',
  })
  @IsOptional()
  @IsUUID('4')
  addressId?: string;

  @ApiPropertyOptional({
    example: 'Llamar al llegar, el cliente paga el envío al motorizado',
  })
  @IsOptional()
  @IsString()
  notes?: string;
}
