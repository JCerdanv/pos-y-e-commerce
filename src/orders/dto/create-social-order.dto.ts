// src/orders/dto/create-social-order.dto.ts

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { OrderStatus } from '../../../generated/prisma/client.js';

export class SocialOrderItemDto {
  @ApiProperty({ example: 'uuid-del-producto' })
  @IsUUID('4')
  productId: string;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  quantity: number;
}

export class CreateSocialOrderDto {
  @ApiProperty({ example: 'Av. Brasil 1890, Jesús María' })
  @IsString()
  @IsNotEmpty({ message: 'La dirección de entrega es obligatoria' })
  deliveryAddressText: string;

  @ApiProperty({ example: 'Sofía Paredes (WhatsApp)' })
  @IsString()
  @IsNotEmpty({ message: 'El nombre del destinatario es obligatorio' })
  recipientName: string;

  @ApiProperty({ example: '+51966555444' })
  @IsString()
  @IsNotEmpty({ message: 'El teléfono del destinatario es obligatorio' })
  recipientPhone: string;

  @ApiPropertyOptional({ enum: [OrderStatus.PENDING, OrderStatus.PAID], example: OrderStatus.PAID })
  @IsOptional()
  @IsEnum([OrderStatus.PENDING, OrderStatus.PAID])
  status?: OrderStatus;

  @ApiPropertyOptional({ example: 'Cliente paga delivery contraentrega' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiProperty({ type: [SocialOrderItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SocialOrderItemDto)
  items: SocialOrderItemDto[];
}
