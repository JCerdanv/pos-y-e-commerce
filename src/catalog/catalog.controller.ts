// src/catalog/catalog.controller.ts

import {
  Body,
  Controller,
  Delete,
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
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '../../generated/prisma/client.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { CatalogService } from './catalog.service.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';

@ApiTags('Catálogo e Inventario')
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  // ==========================================
  // CATEGORÍAS
  // ==========================================

  @Get('categories')
  @ApiOperation({ summary: 'Listar categorías activas (Público)' })
  findAllCategories() {
    return this.catalogService.findAllCategories();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Post('categories')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Crear nueva categoría (Solo ADMIN)' })
  createCategory(@Body() dto: CreateCategoryDto) {
    return this.catalogService.createCategory(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Delete('categories/:id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Eliminar categoría con Soft Delete (Solo ADMIN)' })
  softDeleteCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: any,
  ) {
    return this.catalogService.softDeleteCategory(id, user.id);
  }

  // ==========================================
  // PRODUCTOS
  // ==========================================

  @Get('products')
  @ApiOperation({
    summary: 'Vitrina pública E-commerce (solo con stock > 0 y sin costo de adquisición)',
  })
  @ApiQuery({ name: 'categoryId', required: false })
  @ApiQuery({ name: 'search', required: false })
  findPublicCatalog(
    @Query('categoryId') categoryId?: string,
    @Query('search') search?: string,
  ) {
    return this.catalogService.findPublicCatalog(categoryId, search);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Get('inventory')
  @Roles(Role.ADMIN, Role.CASHIER)
  @ApiOperation({
    summary: 'Inventario completo para tienda física (incluye stock 0 y costo de adquisición)',
  })
  @ApiQuery({ name: 'categoryId', required: false })
  @ApiQuery({ name: 'search', required: false })
  findAllAdminInventory(
    @Query('categoryId') categoryId?: string,
    @Query('search') search?: string,
  ) {
    return this.catalogService.findAllAdminInventory(categoryId, search);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Post('products')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Registrar nuevo producto en inventario (Solo ADMIN)' })
  createProduct(@Body() dto: CreateProductDto) {
    return this.catalogService.createProduct(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Patch('products/:id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Actualizar datos, precio o stock de producto (Solo ADMIN)' })
  updateProduct(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.catalogService.updateProduct(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Delete('products/:id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Soft Delete de producto (conserva historial de ventas)' })
  softDeleteProduct(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: any,
  ) {
    return this.catalogService.softDeleteProduct(id, user.id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Delete('products/:id/force')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary: 'Hard Delete de producto (solo permitido si nunca tuvo ventas ni órdenes)',
  })
  @ApiResponse({ status: 409, description: 'Conflicto si tiene ventas históricas vinculadas' })
  hardDeleteProduct(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalogService.hardDeleteProduct(id);
  }
}
