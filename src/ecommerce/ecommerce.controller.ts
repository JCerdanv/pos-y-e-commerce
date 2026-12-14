// src/ecommerce/ecommerce.controller.ts

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/client.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { AddCartItemDto } from './dto/add-cart-item.dto.js';
import { CheckoutDto } from './dto/checkout.dto.js';
import { UpdateCartItemDto } from './dto/update-cart-item.dto.js';
import { EcommerceService } from './ecommerce.service.js';

@ApiTags('E-commerce (Carrito y Checkout)')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
@Controller('ecommerce')
export class EcommerceController {
  constructor(private readonly ecommerceService: EcommerceService) {}

  @Get('carts/active')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: '[ADMIN] Listar carritos activos o en proceso de compra' })
  findAllActiveCarts() {
    return this.ecommerceService.findAllActiveCarts();
  }

  @Get('cart')
  @ApiOperation({ summary: '[ADMIN, CASHIER, CUSTOMER] Ver carrito de compras actual del usuario autenticado' })
  getMyCart(@CurrentUser() user: any) {
    return this.ecommerceService.getMyCart(user.id);
  }

  @Post('cart/items')
  @ApiOperation({ summary: '[ADMIN, CASHIER, CUSTOMER] Agregar producto al carrito validando stock disponible' })
  addItem(@CurrentUser() user: any, @Body() dto: AddCartItemDto) {
    return this.ecommerceService.addItem(user.id, dto);
  }

  @Patch('cart/items/:itemId')
  @ApiOperation({ summary: '[ADMIN, CASHIER, CUSTOMER] Actualizar cantidad de un producto en el carrito' })
  updateItem(
    @CurrentUser() user: any,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateCartItemDto,
  ) {
    return this.ecommerceService.updateItemQuantity(user.id, itemId, dto);
  }

  @Delete('cart/items/:itemId')
  @ApiOperation({ summary: '[ADMIN, CASHIER, CUSTOMER] Eliminar un producto del carrito' })
  removeItem(
    @CurrentUser() user: any,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.ecommerceService.removeItem(user.id, itemId);
  }

  @Post('checkout')
  @ApiOperation({ summary: '[ADMIN, CASHIER, CUSTOMER] Confirmar pedido web (descuenta stock en transacción, sin incluir envío)' })
  checkout(@CurrentUser() user: any, @Body() dto: CheckoutDto) {
    return this.ecommerceService.checkout(user.id, dto);
  }
}
