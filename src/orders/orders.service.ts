// src/orders/orders.service.ts

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderSource, OrderStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateSocialOrderDto } from './dto/create-social-order.dto.js';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto.js';
import { randomUUID } from 'node:crypto';

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  // 1. Registrar pedido manual captado por redes sociales (Facebook / WhatsApp)
  async createSocialMediaOrder(dto: CreateSocialOrderDto) {
    return this.prisma.$transaction(async (tx) => {
      const quantityByProduct = new Map<string, number>();
      for (const item of dto.items) {
        quantityByProduct.set(
          item.productId,
          (quantityByProduct.get(item.productId) ?? 0) + item.quantity,
        );
      }

      let totalProductsAmount = 0;
      const orderItemsData: Array<{
        productId: string;
        quantity: number;
        unitPrice: number;
        subtotal: number;
      }> = [];

      for (const [productId, quantity] of quantityByProduct.entries()) {
        const product = await tx.product.findUnique({ where: { id: productId } });

        if (!product || product.deletedAt || !product.isActive) {
          throw new NotFoundException(`Producto ${productId} no disponible`);
        }

        // review: Descuento atómico a nivel de fila para evitar sobreventa por concurrencia
        const updated = await tx.product.updateMany({
          where: {
            id: productId,
            deletedAt: null,
            isActive: true,
            stock: { gte: quantity },
          },
          data: {
            stock: { decrement: quantity },
          },
        });

        if (updated.count === 0) {
          throw new BadRequestException(
            `Stock insuficiente para "${product.name}". Disponible: ${product.stock}`,
          );
        }

        const unitPrice = Number(product.salePrice);
        const subtotal = Number((unitPrice * quantity).toFixed(2));
        totalProductsAmount = Number((totalProductsAmount + subtotal).toFixed(2));

        orderItemsData.push({
          productId,
          quantity,
          unitPrice,
          subtotal,
        });
      }

      // review: Crear orden con folio temporal y formatear ORD-YYYY-XXXX usando el seqNum de PostgreSQL
      const tempOrder = await tx.order.create({
        data: {
          deliveryAddressText: dto.deliveryAddressText.trim(),
          recipientName: dto.recipientName.trim(),
          recipientPhone: dto.recipientPhone.trim(),
          orderNumber: `TEMP-${randomUUID().slice(0, 18)}`,
          totalProductsAmount,
          status: dto.status ?? OrderStatus.PENDING,
          source: OrderSource.SOCIAL_MEDIA,
          notes: dto.notes?.trim() ?? null,
          items: {
            create: orderItemsData,
          },
        },
      });

      const orderNumber = `ORD-${new Date().getFullYear()}-${String(tempOrder.seqNum).padStart(4, '0')}`;

      return tx.order.update({
        where: { id: tempOrder.id },
        data: { orderNumber },
        include: {
          items: {
            include: { product: { select: { sku: true, name: true } } },
          },
        },
      });
    });
  }

  // 2. Listar cola de pedidos para gestión logística (ADMIN / CASHIER)
  async findAllOrders(status?: OrderStatus) {
    return this.prisma.order.findMany({
      where: {
        deletedAt: null,
        ...(status ? { status } : {}),
      },
      include: {
        customer: { select: { id: true, fullName: true, ecorreo: true, phone: true } },
        address: true,
        items: {
          include: { product: { select: { sku: true, name: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // 3. Historial de pedidos del cliente web autenticado
  async findMyOrders(customerId: string) {
    return this.prisma.order.findMany({
      where: { customerId, deletedAt: null },
      include: {
        address: true,
        items: {
          include: { product: { select: { sku: true, name: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // 4. Cancelación directa por parte del cliente mientras la orden está PENDING
  async cancelCustomerOrder(orderId: string, customerId: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, customerId, deletedAt: null },
        include: { items: true },
      });

      if (!order) {
        throw new NotFoundException('Orden no encontrada');
      }

      if (order.status !== OrderStatus.PENDING) {
        throw new BadRequestException(
          `Solo puedes cancelar órdenes pendientes de pago (Estado actual: ${order.status})`,
        );
      }

      for (const item of order.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
      }

      return tx.order.update({
        where: { id: orderId },
        data: { status: OrderStatus.CANCELLED },
        include: {
          items: {
            include: { product: { select: { sku: true, name: true } } },
          },
        },
      });
    });
  }

  // 5. Actualizar estado logístico con máquina de estados estricta
  async updateOrderStatus(orderId: string, dto: UpdateOrderStatusDto) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });

      if (!order || order.deletedAt) {
        throw new NotFoundException('Orden no encontrada');
      }

      if (order.status === dto.status) {
        return order;
      }

      // review: Máquina de estados válida para evitar retrocesos o despachos sin pago
      const allowedTransitions: Record<OrderStatus, OrderStatus[]> = {
        [OrderStatus.PENDING]: [OrderStatus.PAID, OrderStatus.CANCELLED],
        [OrderStatus.PAID]: [OrderStatus.ON_THE_WAY, OrderStatus.CANCELLED],
        [OrderStatus.ON_THE_WAY]: [OrderStatus.DELIVERED, OrderStatus.CANCELLED],
        [OrderStatus.DELIVERED]: [],
        [OrderStatus.CANCELLED]: [],
      };

      if (!allowedTransitions[order.status].includes(dto.status)) {
        throw new BadRequestException(
          `Transición logística inválida: no se puede pasar de ${order.status} a ${dto.status}`,
        );
      }

      if (dto.status === OrderStatus.CANCELLED) {
        for (const item of order.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.quantity } },
          });
        }
      }

      return tx.order.update({
        where: { id: orderId },
        data: { status: dto.status },
        include: {
          items: {
            include: { product: { select: { sku: true, name: true } } },
          },
        },
      });
    });
  }
}