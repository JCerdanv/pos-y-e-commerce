// src/dashboard/dashboard.service.ts

import { Injectable } from '@nestjs/common';
import { OrderStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary() {
    const [
      posSales,
      validOrders,
      lowStockProducts,
      outOfStockProducts,
      openRegistersCount,
      pendingOrdersCount,
    ] = await Promise.all([
      // 1. Ventas POS activas con detalle para calcular ganancia real
      this.prisma.posSale.findMany({
        where: { deletedAt: null },
        include: {
          items: {
            include: { product: { select: { purchaseCost: true } } },
          },
        },
      }),

      // 2. Órdenes E-commerce / Redes no canceladas
      this.prisma.order.findMany({
        where: {
          deletedAt: null,
          status: { not: OrderStatus.CANCELLED },
        },
        include: {
          items: {
            include: { product: { select: { purchaseCost: true } } },
          },
        },
      }),

      // 3. Productos con stock crítico (1 a 5 unidades)
      this.prisma.product.findMany({
        where: {
          deletedAt: null,
          isActive: true,
          stock: { gt: 0, lte: 5 },
        },
        select: { id: true, sku: true, name: true, stock: true, salePrice: true },
        orderBy: { stock: 'asc' },
      }),

      // 4. Productos agotados (stock = 0)
      this.prisma.product.findMany({
        where: {
          deletedAt: null,
          isActive: true,
          stock: 0,
        },
        select: { id: true, sku: true, name: true, salePrice: true },
      }),

      // 5. Cajas abiertas actualmente
      this.prisma.cashRegister.count({
        where: { deletedAt: null, status: 'OPEN' },
      }),

      // 6. Pedidos pendientes de despacho
      this.prisma.order.count({
        where: {
          deletedAt: null,
          status: { in: [OrderStatus.PENDING, OrderStatus.PAID, OrderStatus.ON_THE_WAY] },
        },
      }),
    ]);

    // Cálculo de ingresos y costos POS
    let posRevenue = 0;
    let posCost = 0;
    for (const sale of posSales) {
      posRevenue += Number(sale.totalAmount);
      for (const item of sale.items) {
        posCost += Number(item.product.purchaseCost) * item.quantity;
      }
    }

    // Cálculo de ingresos y costos E-commerce + Redes Sociales
    let ecommerceRevenue = 0;
    let ecommerceCost = 0;
    for (const order of validOrders) {
      ecommerceRevenue += Number(order.totalProductsAmount);
      for (const item of order.items) {
        ecommerceCost += Number(item.product.purchaseCost) * item.quantity;
      }
    }

    const totalRevenue = Number((posRevenue + ecommerceRevenue).toFixed(2));
    const totalCost = Number((posCost + ecommerceCost).toFixed(2));
    const netProfit = Number((totalRevenue - totalCost).toFixed(2));

    return {
      kpis: {
        totalRevenue,
        posRevenue: Number(posRevenue.toFixed(2)),
        ecommerceRevenue: Number(ecommerceRevenue.toFixed(2)),
        totalCost,
        netProfit,
        profitMarginPercent:
          totalRevenue > 0 ? Number(((netProfit / totalRevenue) * 100).toFixed(1)) : 0,
      },
      operations: {
        totalPosSalesCount: posSales.length,
        totalOrdersCount: validOrders.length,
        openRegistersCount,
        pendingOrdersCount,
      },
      inventoryAlerts: {
        lowStockCount: lowStockProducts.length,
        outOfStockCount: outOfStockProducts.length,
        lowStockProducts,
        outOfStockProducts,
      },
    };
  }
}
