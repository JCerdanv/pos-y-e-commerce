// src/catalog/catalog.service.ts

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  // ==========================================
  // CATEGORÍAS
  // ==========================================

  async createCategory(dto: CreateCategoryDto) {
    return this.prisma.category.create({
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim(),
      },
    });
  }

  async findAllCategories() {
    return this.prisma.category.findMany({
      where: { deletedAt: null },
      include: {
        _count: {
          select: { products: { where: { deletedAt: null, isActive: true } } },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async softDeleteCategory(id: string, userId: string) {
    const category = await this.prisma.category.findUnique({ where: { id } });
    if (!category || category.deletedAt) {
      throw new NotFoundException('Categoría no encontrada');
    }

    const activeProducts = await this.prisma.product.count({
      where: { categoryId: id, deletedAt: null },
    });

    if (activeProducts > 0) {
      throw new BadRequestException(
        `No se puede eliminar la categoría porque tiene ${activeProducts} producto(s) activo(s)`,
      );
    }

    return this.prisma.category.update({
      where: { id },
      data: { deletedAt: new Date(), deletedBy: userId },
    });
  }

  // ==========================================
  // PRODUCTOS (VITRINA PÚBLICA VS GESTIÓN INTERNA) AGRUPADOS POR CATEGORÍA
  // ==========================================

  async createProduct(dto: CreateProductDto) {
    if (dto.salePrice < dto.purchaseCost) {
      throw new BadRequestException(
        'El precio de venta no puede ser menor al costo de adquisición',
      );
    }

    return this.prisma.product.create({
      data: {
        categoryId: dto.categoryId,
        sku: dto.sku.toUpperCase().trim(),
        name: dto.name.trim(),
        description: dto.description?.trim(),
        purchaseCost: dto.purchaseCost,
        salePrice: dto.salePrice,
        stock: dto.stock,
        isActive: dto.isActive ?? true,
      },
      include: { category: { select: { id: true, name: true } } },
    });
  }


  // Vitrina pública E-commerce: oculta agotados y NUNCA expone purchaseCost
  async findPublicCatalog(categoryId?: string, search?: string) {
    const productFilter = {
      deletedAt: null,
      isActive: true,
      stock: { gt: 0 },
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { sku: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const categories = await this.prisma.category.findMany({
      where: {
        deletedAt: null,
        ...(categoryId ? { id: categoryId } : {}),
        products: { some: productFilter }, // Solo devuelve categorías con productos disponibles
      },
      select: {
        id: true,
        name: true,
        description: true,
        products: {
          where: productFilter,
          select: {
            id: true,
            sku: true,
            name: true,
            description: true,
            salePrice: true,
            stock: true,
          },
          orderBy: { sku: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });

    return categories.map((cat) => ({
      ...cat,
      productsCount: cat.products.length,
    }));
  }

  // Inventario completo para ADMIN y CASHIER (incluye purchaseCost y stock 0)
  async findAllAdminInventory(categoryId?: string, search?: string) {
    const productFilter = {
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { sku: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const categories = await this.prisma.category.findMany({
      where: {
        deletedAt: null,
        ...(categoryId ? { id: categoryId } : {}),
        ...(search ? { products: { some: productFilter } } : {}),
      },
      select: {
        id: true,
        name: true,
        description: true,
        products: {
          where: productFilter,
          select: {
            id: true,
            sku: true,
            name: true,
            description: true,
            purchaseCost: true,
            salePrice: true,
            stock: true,
            isActive: true,
            updatedAt: true,
          },
          orderBy: [{ stock: 'asc' }, { sku: 'asc' }],
        },
      },
      orderBy: { name: 'asc' },
    });

    return categories.map((cat) => ({
      ...cat,
      productsCount: cat.products.length,
    }));
  }

  async updateProduct(id: string, dto: UpdateProductDto) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('Producto no encontrado');
    }

    const finalSalePrice = dto.salePrice ?? Number(existing.salePrice);
    const finalPurchaseCost = dto.purchaseCost ?? Number(existing.purchaseCost);

    if (finalSalePrice < finalPurchaseCost) {
      throw new BadRequestException(
        'El precio de venta no puede ser menor al costo de adquisición',
      );
    }

    return this.prisma.product.update({
      where: { id },
      data: {
        // ...dto,
        // ...(dto.sku ? { sku: dto.sku.toUpperCase().trim() } : {}),
        // ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
        ...(dto.sku !== undefined ? { sku: dto.sku.toUpperCase().trim() } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        ...(dto.purchaseCost !== undefined ? { purchaseCost: dto.purchaseCost } : {}),
        ...(dto.salePrice !== undefined ? { salePrice: dto.salePrice } : {}),
        ...(dto.stock !== undefined ? { stock: dto.stock } : {}),
       ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),        
      },
      include: { category: { select: { id: true, name: true } } },
    });
  }

  // Soft Delete: conserva historial en boletas y órdenes pasadas
  async softDeleteProduct(id: string, userId: string) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('Producto no encontrado');
    }

    return this.prisma.product.update({
      where: { id },
      data: {
        isActive: false,
        deletedAt: new Date(),
        deletedBy: userId,
      },
      select: { id: true, sku: true, name: true, deletedAt: true },
    });
  }

  // Hard Delete: eliminación física (PrismaExceptionFilter captura P2003 si tiene ventas)
  async hardDeleteProduct(id: string) {
    return this.prisma.product.delete({
      where: { id },
      select: { id: true, sku: true, name: true },
    });
  }
}
