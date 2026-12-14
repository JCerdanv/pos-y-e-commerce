// src/pos/pos.controller.ts

import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/client.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { CloseRegisterDto } from './dto/close-register.dto.js';
import { CreatePosSaleDto } from './dto/create-pos-sale.dto.js';
import { OpenRegisterDto } from './dto/open-register.dto.js';
import { PosService } from './pos.service.js';

@ApiTags('Punto de Venta (POS) y Caja')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.CASHIER)
@Controller('pos')
export class PosController {
  constructor(private readonly posService: PosService) {}

  @Post('registers/open')
   @ApiOperation({ summary: '[ADMIN, CASHIER] Abrir turno de caja con monto inicial' })
  openRegister(@CurrentUser() user: any, @Body() dto: OpenRegisterDto) {
    return this.posService.openRegister(user.id, dto);
  }

  @Get('registers/current')
  @ApiOperation({ summary: '[ADMIN, CASHIER] Consultar caja abierta actual y ventas del turno' })
  getCurrentRegister(@CurrentUser() user: any) {
    return this.posService.getCurrentRegister(user.id);
  }

  @Post('sales')
  @ApiOperation({
    summary: '[ADMIN, CASHIER] Registrar venta de mostrador (descuenta stock en transacción atómica)',
  })
  @ApiResponse({ status: 201, description: 'Venta registrada y stock descontado' })
  @ApiResponse({ status: 400, description: 'Caja cerrada o stock insuficiente' })
  createSale(@CurrentUser() user: any, @Body() dto: CreatePosSaleDto) {
    return this.posService.createSale(user.id, dto);
  }

  @Post('registers/:id/close')
  @ApiOperation({ summary: '[ADMIN, CASHIER] Cerrar caja y generar arqueo (esperado vs contado)' })
  closeRegister(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: any,
    @Body() dto: CloseRegisterDto,
  ) {
    return this.posService.closeRegister(id, user.id, dto);
  }
}
