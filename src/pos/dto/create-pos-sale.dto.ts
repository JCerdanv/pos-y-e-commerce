// src/pos/dto/create-pos-sale.dto.ts

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaymentMethod } from '../../../generated/prisma/client.js';

export class PosSaleItemDto {
  @ApiProperty({ example: 'uuid-del-producto' })
  @IsUUID('4')
  productId: string;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1, { message: 'La cantidad mínima por producto es 1' })
  quantity: number;
}

export class CreatePosSaleDto {
  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.CASH })
  @IsEnum(PaymentMethod, { message: 'Método de pago inválido (CASH, CARD, QR_TRANSFER)' })
  paymentMethod: PaymentMethod;

  @ApiPropertyOptional({
    example: 'uuid-del-contacto-frecuente',
    description: 'ID opcional de customer_contacts para fidelización o comprobante',
  })
  @IsOptional()
  @IsUUID('4')
  customerContactId?: string;

  @ApiProperty({ type: [PosSaleItemDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'La venta debe contener al menos un producto' })
  @ValidateNested({ each: true })
  @Type(() => PosSaleItemDto)
  items: PosSaleItemDto[];
}
