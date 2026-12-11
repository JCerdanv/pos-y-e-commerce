// src/pos/dto/close-register.dto.ts

import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, Min } from 'class-validator';

export class CloseRegisterDto {
  @ApiProperty({
    example: 450.0,
    description: 'Monto físico contado en caja al finalizar el turno',
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0, { message: 'El monto contado no puede ser negativo' })
  actualAmount: number;
}
