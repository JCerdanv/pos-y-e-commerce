// src/orders/orders.controller.ts

import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { OrderStatus, Role } from '../../generated/prisma/client.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { CreateSocialOrderDto } from './dto/create-social-order.dto.js';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto.js';
import { OrdersService } from './orders.service.js';

@ApiTags('Órdenes y Logística')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post('social-media')
  @Roles(Role.ADMIN, Role.CASHIER)
  @ApiOperation({
      summary: '[ADMIN, CASHIER] Registrar pedido manual desde redes sociales (Facebook / WhatsApp)',
  })
  createSocialMediaOrder(@Body() dto: CreateSocialOrderDto) {
    return this.ordersService.createSocialMediaOrder(dto);
  }

  @Get()
  @Roles(Role.ADMIN, Role.CASHIER)
  @ApiOperation({ summary: '[ADMIN, CASHIER] Listar cola de pedidos web y redes sociales' })
  @ApiQuery({ name: 'status', enum: OrderStatus, required: false })
  findAllOrders(@Query('status') status?: OrderStatus) {
    return this.ordersService.findAllOrders(status);
  }

  @Get('my-orders')
  @ApiOperation({ summary: '[ADMIN, CASHIER, CUSTOMER] Consultar historial de compras del cliente autenticado' })
  findMyOrders(@CurrentUser() user: any) {
    return this.ordersService.findMyOrders(user.id);
  }

  @Patch(':id/cancel')
  @Roles(Role.CUSTOMER)
  @ApiOperation({ summary: '[CUSTOMER] Cancelar mi orden pendiente de pago y liberar stock' })
  cancelMyOrder(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: any,
  ) {
    return this.ordersService.cancelCustomerOrder(id, user.id);
  }

  @Patch(':id/status')
  @Roles(Role.ADMIN, Role.CASHIER)
  @ApiOperation({
    summary: '[ADMIN, CASHIER] Cambiar estado logístico (si pasa a CANCELLED repone stock automáticamente)',
  })
  updateOrderStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.ordersService.updateOrderStatus(id, dto);
  }
}
