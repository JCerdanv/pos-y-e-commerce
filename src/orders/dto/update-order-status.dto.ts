// src/orders/dto/update-order-status.dto.ts

import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { OrderStatus } from '../../../generated/prisma/client.js';

export class UpdateOrderStatusDto {
  @ApiProperty({
    enum: OrderStatus,
    example: OrderStatus.ON_THE_WAY,
    description: 'PENDING | PAID | ON_THE_WAY | DELIVERED | CANCELLED',
  })
  @IsEnum(OrderStatus, { message: 'Estado de orden inválido' })
  status: OrderStatus;
}
