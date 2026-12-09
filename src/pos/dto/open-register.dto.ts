// src/pos/dto/open-register.dto.ts

import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, Min } from 'class-validator';

export class OpenRegisterDto {
  @ApiProperty({
    example: 200.0,
    description: 'Monto inicial en efectivo con el que se abre la caja',
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0, { message: 'El monto inicial no puede ser negativo' })
  initialAmount: number;
}
