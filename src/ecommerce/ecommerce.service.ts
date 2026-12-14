// src/ecommerce/ecommerce.service.ts

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderSource, OrderStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AddCartItemDto } from './dto/add-cart-item.dto.js';
import { CheckoutDto } from './dto/checkout.dto.js';
import { UpdateCartItemDto } from './dto/update-cart-item.dto.js';
import { randomUUID } from 'node:crypto';

@Injectable()
export class EcommerceService {
  constructor(private readonly prisma: PrismaService) {}

  // review: Lista todos los carritos activos con ítems en proceso para supervisión del ADMIN
  async findAllActiveCarts() {
    const carts = await this.prisma.cart.findMany({
      where: {
        deletedAt: null,
        items: {
          some: { deletedAt: null },
        },
      },
      include: {
        user: {
          select: {
            id: true,
            ecorreo: true,
            fullName: true,
            phone: true,
          },
        },
        items: {
          where: { deletedAt: null },
          include: {
            product: {
              select: {
                id: true,
                sku: true,
                name: true,
                salePrice: true,
                stock: true,
              },
            },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return carts.map((cart) => {
      const estimatedTotal = cart.items.reduce(
        (acc, item) => acc + Number(item.product.salePrice) * item.quantity,
        0,
      );

      return {
        cartId: cart.id,
        customer: cart.user,
        itemsCount: cart.items.reduce((acc, item) => acc + item.quantity, 0),
        estimatedTotal,
        lastActivityAt: cart.updatedAt,
        items: cart.items.map((item) => ({
          id: item.id,
          productId: item.productId,
          sku: item.product.sku,
          name: item.product.name,
          quantity: item.quantity,
          unitPrice: Number(item.product.salePrice),
          subtotal: Number(item.product.salePrice) * item.quantity,
        })),
      };
    });
  }

  // Obtener carrito activo del cliente con cálculo de subtotales
  async getMyCart(userId: string) {
    const cart = await this.prisma.cart.upsert({
      where: { userId },
      update: {},
      create: { userId },
      include: {
        items: {
          where: { deletedAt: null },
          include: {
            product: {
              select: {
                id: true,
                sku: true,
                name: true,
                salePrice: true,
                stock: true,
                isActive: true,
                deletedAt: true,
              },
            },
          },
          orderBy: { id: 'asc' },
        },
      },
    });

    const formattedItems = cart.items.map((item) => {
      const unitPrice = Number(item.product.salePrice);
      const subtotal = Number((unitPrice * item.quantity).toFixed(2));
      return {
        id: item.id,
        productId: item.productId,
        sku: item.product.sku,
        name: item.product.name,
        unitPrice,
        quantity: item.quantity,
        availableStock: item.product.stock,
        subtotal,
      };
    });

    const totalProductsAmount = Number(
      formattedItems.reduce((acc, item) => acc + item.subtotal, 0).toFixed(2),
    );

    return {
      cartId: cart.id,
      itemsCount: formattedItems.length,
      totalProductsAmount,
      items: formattedItems,
    };
  }

  // Agregar producto al carrito validando stock disponible
  async addItem(userId: string, dto: AddCartItemDto) {
    const product = await this.prisma.product.findUnique({
      where: { id: dto.productId },
    });

    if (!product || product.deletedAt || !product.isActive) {
      throw new NotFoundException('Producto no disponible en la tienda');
    }

    if (product.stock <= 0) {
      throw new BadRequestException(`El producto "${product.name}" está agotado`);
    }

    const cart = await this.prisma.cart.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });

    const existingItem = await this.prisma.cartItem.findUnique({
      where: {
        cartId_productId: { cartId: cart.id, productId: dto.productId },
      },
    });

    const newQuantity =
      (existingItem && !existingItem.deletedAt ? existingItem.quantity : 0) +
      dto.quantity;

    if (newQuantity > product.stock) {
      throw new BadRequestException(
        `Stock insuficiente para "${product.name}". Disponible: ${product.stock}`,
      );
    }

    await this.prisma.cartItem.upsert({
      where: {
        cartId_productId: { cartId: cart.id, productId: dto.productId },
      },
      update: {
        quantity: newQuantity,
        deletedAt: null,
      },
      create: {
        cartId: cart.id,
        productId: dto.productId,
        quantity: dto.quantity,
      },
    });

    return this.getMyCart(userId);
  }

  // Actualizar cantidad de un ítem del carrito
  async updateItemQuantity(userId: string, itemId: string, dto: UpdateCartItemDto) {
    const item = await this.prisma.cartItem.findUnique({
      where: { id: itemId },
      include: { cart: true, product: true },
    });

    if (!item || item.deletedAt || item.cart.userId !== userId) {
      throw new NotFoundException('Ítem no encontrado en tu carrito');
    }

    if (dto.quantity > item.product.stock) {
      throw new BadRequestException(
        `Stock insuficiente para "${item.product.name}". Disponible: ${item.product.stock}`,
      );
    }

    await this.prisma.cartItem.update({
      where: { id: itemId },
      data: { quantity: dto.quantity },
    });

    return this.getMyCart(userId);
  }

  // Quitar ítem del carrito
  async removeItem(userId: string, itemId: string) {
    const item = await this.prisma.cartItem.findUnique({
      where: { id: itemId },
      include: { cart: true },
    });

    if (!item || item.deletedAt || item.cart.userId !== userId) {
      throw new NotFoundException('Ítem no encontrado en tu carrito');
    }

    await this.prisma.cartItem.delete({ where: { id: itemId } });
    return this.getMyCart(userId);
  }

  // Checkout transaccional: convierte carrito en Orden (sin costo de envío) y descuenta stock
  async checkout(userId: string, dto: CheckoutDto) {
    return this.prisma.$transaction(async (tx) => {
      const cart = await tx.cart.findUnique({
        where: { userId },
        include: {
          items: {
            where: { deletedAt: null },
            include: { product: true },
          },
        },
      });

      if (!cart || cart.items.length === 0) {
        throw new BadRequestException('Tu carrito de compras está vacío');
      }

      const address = dto.addressId
        ? await tx.customerAddress.findFirst({
            where: { id: dto.addressId, userId, deletedAt: null },
          })
        : await tx.customerAddress.findFirst({
            where: { userId, deletedAt: null },
            orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
          });

      if (!address) {
        throw new BadRequestException(
          'Debe registrar una dirección de entrega antes de confirmar el pedido',
        );
      }

      let totalProductsAmount = 0;
      const orderItemsData: Array<{
        productId: string;
        quantity: number;
        unitPrice: number;
        subtotal: number;
      }> = [];

      for (const item of cart.items) {
        const freshProduct = await tx.product.findUnique({
          where: { id: item.productId },
        });

        if (!freshProduct || freshProduct.deletedAt || !freshProduct.isActive) {
          throw new BadRequestException(
            `El producto "${item.product.name}" ya no está disponible`,
          );
        }

        // review: Descuento atómico a nivel de fila para evitar race condition en checkout
        const updated = await tx.product.updateMany({
          where: {
            id: freshProduct.id,
            deletedAt: null,
            isActive: true,
            stock: { gte: item.quantity },
          },
          data: {
            stock: { decrement: item.quantity },
          },
        });

        if (updated.count === 0) {
          throw new BadRequestException(
            `Stock insuficiente para "${freshProduct.name}". Disponible: ${freshProduct.stock}, en carrito: ${item.quantity}`,
          );
        }

        const unitPrice = Number(freshProduct.salePrice);
        const subtotal = Number((unitPrice * item.quantity).toFixed(2));
        totalProductsAmount = Number((totalProductsAmount + subtotal).toFixed(2));

        orderItemsData.push({
          productId: freshProduct.id,
          quantity: item.quantity,
          unitPrice,
          subtotal,
        });
      }

      const tempOrder = await tx.order.create({
        data: {
          customerId: userId,
          addressId: address.id,
          orderNumber: `TEMP-${randomUUID().slice(0, 18)}`,
          totalProductsAmount,
          status: OrderStatus.PENDING,
          source: OrderSource.WEB,
          notes: dto.notes?.trim() ?? null,
          items: {
            create: orderItemsData,
          },
        },
      });

      const orderNumber = `ORD-${new Date().getFullYear()}-${String(tempOrder.seqNum).padStart(4, '0')}`;

      const createdOrder = await tx.order.update({
        where: { id: tempOrder.id },
        data: { orderNumber },
        include: {
          address: true,
          items: {
            include: { product: { select: { sku: true, name: true } } },
          },
        },
      });

      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });

      return createdOrder;
    });
  }
}
