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
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { AddCartItemDto } from './dto/add-cart-item.dto.js';
import { CheckoutDto } from './dto/checkout.dto.js';
import { UpdateCartItemDto } from './dto/update-cart-item.dto.js';
import { EcommerceService } from './ecommerce.service.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { Role } from '../../generated/prisma/client.js';

@ApiTags('E-commerce (Carrito y Checkout)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('ecommerce')
export class EcommerceController {
  constructor(private readonly ecommerceService: EcommerceService) {}

  @Get('cart')
  @ApiOperation({ summary: 'Ver carrito de compras actual del usuario autenticado' })
  getMyCart(@CurrentUser() user: any) {
    return this.ecommerceService.getMyCart(user.id);
  }

  @Get('carts/active')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary: '(Solo ADMIN) Listar carritos activos o en proceso de compra',
  })
  findAllActiveCarts() {
    return this.ecommerceService.findAllActiveCarts();
  }

  @Post('cart/items')
  @ApiOperation({ summary: 'Agregar producto al carrito validando stock disponible' })
  addItem(@CurrentUser() user: any, @Body() dto: AddCartItemDto) {
    return this.ecommerceService.addItem(user.id, dto);
  }

  @Patch('cart/items/:itemId')
  @ApiOperation({ summary: 'Actualizar cantidad de un producto en el carrito' })
  updateItemQuantity(
    @CurrentUser() user: any,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateCartItemDto,
  ) {
    return this.ecommerceService.updateItemQuantity(user.id, itemId, dto);
  }

  @Delete('cart/items/:itemId')
  @ApiOperation({ summary: 'Eliminar un producto del carrito' })
  removeItem(
    @CurrentUser() user: any,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.ecommerceService.removeItem(user.id, itemId);
  }

  @Post('checkout')
  @ApiOperation({
    summary: 'Confirmar pedido web (descuenta stock en transacción, sin incluir envío)',
  })
  @ApiResponse({ status: 201, description: 'Orden generada y carrito vaciado' })
  @ApiResponse({ status: 400, description: 'Carrito vacío, sin dirección o sin stock' })
  checkout(@CurrentUser() user: any, @Body() dto: CheckoutDto) {
    return this.ecommerceService.checkout(user.id, dto);
  }
}
