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
        select: {
          id: true,
          sku: true,
          name: true,
          stock: true,
          salePrice: true,
          posSaleItems: {
            where: { deletedAt: null, posSale: { deletedAt: null } },
            select: { posSale: { select: { createdAt: true } } },
            orderBy: { posSale: { createdAt: 'desc' } },
            take: 1,
          },
          orderItems: {
            where: {
              deletedAt: null,
              order: { deletedAt: null, status: { not: OrderStatus.CANCELLED } },
            },
            select: { order: { select: { createdAt: true } } },
            orderBy: { order: { createdAt: 'desc' } },
            take: 1,
          },
        },
        orderBy: { stock: 'asc' },
      }),

      // 4. Productos agotados (stock = 0)
      this.prisma.product.findMany({
        where: {
          deletedAt: null,
          isActive: true,
          stock: 0,
        },
        select: {
          id: true,
          sku: true,
          name: true,
          salePrice: true,
          posSaleItems: {
            where: { deletedAt: null, posSale: { deletedAt: null } },
            select: { posSale: { select: { createdAt: true } } },
            orderBy: { posSale: { createdAt: 'desc' } },
            take: 1,
          },
          orderItems: {
            where: {
              deletedAt: null,
              order: { deletedAt: null, status: { not: OrderStatus.CANCELLED } },
            },
            select: { order: { select: { createdAt: true } } },
            orderBy: { order: { createdAt: 'desc' } },
            take: 1,
          },
        },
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

    // Formatear productos en alerta incluyendo la última fecha de venta
    const formatAlertProduct = (p: any) => {
      const posDate = p.posSaleItems?.[0]?.posSale.createdAt ?? null;
      const ordDate = p.orderItems?.[0]?.order.createdAt ?? null;
      const latest =
        posDate && ordDate ? (posDate > ordDate ? posDate : ordDate) : (posDate ?? ordDate);
      return {
        id: p.id,
        sku: p.sku,
        name: p.name,
        stock: p.stock ?? 0,
        salePrice: p.salePrice,
        lastSaleDate: latest,
      };
    };

    const formattedLowStock = lowStockProducts.map(formatAlertProduct);
    const formattedOutOfStock = outOfStockProducts.map(formatAlertProduct);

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
        lowStockCount: formattedLowStock.length,
        outOfStockCount: formattedOutOfStock.length,
        lowStockProducts: formattedLowStock,
        outOfStockProducts: formattedOutOfStock,
      },
    };
  }


  // exporta ventas generado CSV  exportSalesCsv
  async exportSalesCsv(): Promise<Buffer> {
    const [posSales, orders] = await Promise.all([
      this.prisma.posSale.findMany({
        where: { deletedAt: null },
        include: {
          cashier: { select: { fullName: true } },
          items: { include: { product: { select: { purchaseCost: true } } } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.order.findMany({
        where: { deletedAt: null },
        include: {
          customer: { select: { fullName: true } },
          items: { include: { product: { select: { purchaseCost: true } } } },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    // Encabezados separados por ';' (estándar para Excel en español)
    const headers = [
      'Canal',
      'Comprobante / Orden',
      'Fecha',
      'Cliente / Cajero',
      'Estado / Metodo Pago',
      'Ingreso Total (S/)',
      'Costo Productos (S/)',
      'Utilidad Neta (S/)',
    ];

    const rows: string[] = [headers.join(';')];

    // Filas de Ventas Mostrador (POS)
    for (const sale of posSales) {
      const revenue = Number(sale.totalAmount);
      const cost = sale.items.reduce(
        (acc, item) => acc + Number(item.product.purchaseCost) * item.quantity,
        0,
      );
      const profit = Number((revenue - cost).toFixed(2));
      const dateStr = sale.createdAt.toLocaleString('es-PE');

      rows.push(
        [
          'POS Mostrador',
          this.escapeCsvCell(sale.receiptNumber),
          this.escapeCsvCell(dateStr),
          this.escapeCsvCell(sale.cashier.fullName),
          sale.paymentMethod,
          revenue.toFixed(2),
          cost.toFixed(2),
          profit.toFixed(2),
        ].join(';'),
      );
    }

    // Filas de Órdenes E-commerce y Redes Sociales
    for (const order of orders) {
      const revenue = Number(order.totalProductsAmount);
      const cost = order.items.reduce(
        (acc, item) => acc + Number(item.product.purchaseCost) * item.quantity,
        0,
      );
      const profit = order.status === 'CANCELLED' ? 0 : Number((revenue - cost).toFixed(2));
      const clientName = order.customer?.fullName ?? order.recipientName ?? 'Cliente Web';
      const dateStr = order.createdAt.toLocaleString('es-PE');

      rows.push(
        [
          order.source === 'WEB' ? 'E-commerce Web' : 'Redes Sociales',
          this.escapeCsvCell(order.orderNumber),
          this.escapeCsvCell(dateStr),
          this.escapeCsvCell(clientName),
          order.status,
          revenue.toFixed(2),
          cost.toFixed(2),
          profit.toFixed(2),
        ].join(';'),
      );
    }

    return this.toLatin1CsvBuffer(rows);
  }

  // exporta inventario generado CSV   exportInventoryCsv
  async exportInventoryCsv(): Promise<Buffer> {
    const products = await this.prisma.product.findMany({
      where: { deletedAt: null },
      include: {
        category: { select: { name: true } },
        posSaleItems: {
          where: { deletedAt: null, posSale: { deletedAt: null } },
          select: { posSale: { select: { createdAt: true } } },
          orderBy: { posSale: { createdAt: 'desc' } },
          take: 1,
        },
        orderItems: {
          where: {
            deletedAt: null,
            order: { deletedAt: null, status: { not: OrderStatus.CANCELLED } },
          },
          select: { order: { select: { createdAt: true } } },
          orderBy: { order: { createdAt: 'desc' } },
          take: 1,
        },
      },
      orderBy: [{ category: { name: 'asc' } }, { sku: 'asc' }],
    });

    const headers = [
      'SKU',
      'Categoria',
      'Producto',
      'Estado',
      'Ultima Venta',
      'Stock Actual',
      'Costo Unitario (S/)',
      'Precio Venta (S/)',
      'Valorizado Costo Total (S/)',
      'Valorizado Venta Total (S/)',
      'Ganancia Potencial (S/)',
    ];

    const rows: string[] = [headers.join(';')];

    for (const prod of products) {
      const costUnit = Number(prod.purchaseCost);
      const priceUnit = Number(prod.salePrice);
      const totalCostVal = Number((costUnit * prod.stock).toFixed(2));
      const totalSaleVal = Number((priceUnit * prod.stock).toFixed(2));
      const potentialProfit = Number((totalSaleVal - totalCostVal).toFixed(2));

      const statusLabel = !prod.isActive
        ? 'Inactivo'
        : prod.stock === 0
          ? 'Agotado'
          : prod.stock <= 5
            ? 'Stock Critico'
            : 'Disponible';

      const lastPosDate = prod.posSaleItems[0]?.posSale.createdAt ?? null;
      const lastOrderDate = prod.orderItems[0]?.order.createdAt ?? null;

      let latestSaleDate: Date | null = null;
      if (lastPosDate && lastOrderDate) {
        latestSaleDate = lastPosDate > lastOrderDate ? lastPosDate : lastOrderDate;
      } else {
        latestSaleDate = lastPosDate ?? lastOrderDate;
      }

      const lastSaleLabel = latestSaleDate
        ? latestSaleDate.toLocaleString('es-PE', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'Sin ventas';

      rows.push(
        [
          this.escapeCsvCell(prod.sku),
          this.escapeCsvCell(prod.category.name),
          this.escapeCsvCell(prod.name),
          statusLabel,
          this.escapeCsvCell(lastSaleLabel),
          prod.stock,
          costUnit.toFixed(2),
          priceUnit.toFixed(2),
          totalCostVal.toFixed(2),
          totalSaleVal.toFixed(2),
          potentialProfit.toFixed(2),
        ].join(';'),
      );
    }

    return this.toLatin1CsvBuffer(rows);
  }

  // consulta auditoría y eventos del sistema  getAuditLogs
  async getAuditLogs(limit = 50, method?: string) {
    return this.prisma.auditLog.findMany({
      where: {
        // ...(method ? { method: method.toUpperCase().trim() } : {}),
        method: method ? method.toUpperCase().trim() : undefined,
      },
      include: {
        user: {
          select: { id: true, fullName: true, ecorreo: true, role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 200),
    });
  }

  // exporta auditoría y eventos del sistema generado CSV   exportAuditLogsCsv
  async exportAuditLogsCsv(): Promise<Buffer> {
    const logs = await this.prisma.auditLog.findMany({
      include: {
        user: {
          select: { fullName: true, ecorreo: true, role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 1000, // Últimos 1,000 eventos del sistema
    });

    const headers = [
      'Fecha y Hora',
      'Usuario',
      'Correo',
      'Rol',
      'Metodo HTTP',
      'Ruta / Endpoint',
      'Codigo Estado',
      'Duracion (ms)',
      'IP Origen',
    ];

    const rows: string[] = [headers.join(';')];

    for (const log of logs) {
      const cleanIp =
        log.ip === '::1'
          ? '127.0.0.1'
          : log.ip?.startsWith('::ffff:')
            ? log.ip.replace('::ffff:', '')
            : (log.ip ?? '-');

      const dateStr = log.createdAt.toLocaleString('es-PE');
      const userName = log.user?.fullName ?? 'Anonimo / Publico';
      const userEmail = log.user?.ecorreo ?? '-';
      const userRole = log.user?.role ?? 'PUBLIC';

      rows.push(
        [
          this.escapeCsvCell(dateStr),
          this.escapeCsvCell(userName),
          this.escapeCsvCell(userEmail),
          userRole,
          log.method,
          this.escapeCsvCell(log.url),
          log.statusCode,
          log.durationMs,
          this.escapeCsvCell(cleanIp),
        ].join(';'),
      );
    }

    return this.toLatin1CsvBuffer(rows);
  }






  // exporta resumen ejecutivo consolidado generado CSV  exportSummaryCsv
  async exportSummaryCsv(): Promise<Buffer> {
    const summary = await this.getSummary();

    const formatLastSale = (date: Date | null) =>
      date
        ? new Date(date).toLocaleString('es-PE', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'Sin ventas';

    const lines: string[] = [
      'REPORTE EJECUTIVO CONSOLIDADO',
      '',
      '1. INDICADORES FINANCIEROS (KPIs)',
      'Concepto;Valor',
      `Ingresos Totales (S/);${summary.kpis.totalRevenue.toFixed(2)}`,
      `Ingresos POS Mostrador (S/);${summary.kpis.posRevenue.toFixed(2)}`,
      `Ingresos E-commerce y Redes (S/);${summary.kpis.ecommerceRevenue.toFixed(2)}`,
      `Costo Total Productos Vendidos (S/);${summary.kpis.totalCost.toFixed(2)}`,
      `Utilidad Neta Real (S/);${summary.kpis.netProfit.toFixed(2)}`,
      `Margen de Ganancia (%);${summary.kpis.profitMarginPercent}%`,
      '',
      '2. RESUMEN OPERATIVO',
      'Indicador;Cantidad',
      `Ventas POS Registradas;${summary.operations.totalPosSalesCount}`,
      `Ordenes E-commerce / Redes Validas;${summary.operations.totalOrdersCount}`,
      `Cajas Abiertas Actualmente;${summary.operations.openRegistersCount}`,
      `Pedidos Pendientes de Despacho;${summary.operations.pendingOrdersCount}`,
      '',
      '3. ALERTAS DE INVENTARIO (STOCK CRITICO Y AGOTADOS)',
      'Estado;SKU;Producto;Ultima Venta;Stock Actual;Precio Venta (S/)',
    ];

    for (const prod of summary.inventoryAlerts.outOfStockProducts) {
      lines.push(
        `AGOTADO;${this.escapeCsvCell(prod.sku)};${this.escapeCsvCell(prod.name)};${this.escapeCsvCell(formatLastSale(prod.lastSaleDate))};0;${Number(prod.salePrice).toFixed(2)}`,
      );
    }

    for (const prod of summary.inventoryAlerts.lowStockProducts) {
      lines.push(
        `STOCK CRITICO;${this.escapeCsvCell(prod.sku)};${this.escapeCsvCell(prod.name)};${this.escapeCsvCell(formatLastSale(prod.lastSaleDate))};${prod.stock};${Number(prod.salePrice).toFixed(2)}`,
      );
    }

    if (
      summary.inventoryAlerts.outOfStockProducts.length === 0 &&
      summary.inventoryAlerts.lowStockProducts.length === 0
    ) {
      lines.push('OK;-;"Sin alertas de stock";-;-;-');
    }

    return this.toLatin1CsvBuffer(lines);
  }

    // review: Repara doble codificacion UTF-8 (ej. "MarÃ­a" -> "María") conservando tildes y ñ
  private fixMojibake(text: string): string {
    if (/Ã[\x80-\xBF]/.test(text)) {
      try {
        return Buffer.from(text, 'latin1').toString('utf-8');
      } catch {
        return text;
      }
    }
    return text;
  }


  private escapeCsvCell(value: string | number): string {
    // const str = String(value ?? '');
    // review: Limpia posible mojibake antes de formatear la celda CSV
    const str = this.fixMojibake(String(value ?? ''));    
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  private toLatin1CsvBuffer(rows: string[]): Buffer {
    const generatedAt = new Date().toLocaleString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    const rowsWithFooter = [
      ...rows,
      '',
      `Reporte generado el:;${this.escapeCsvCell(generatedAt)}`,
    ];

    // const bom = Buffer.from([0xef, 0xbb, 0xbf]);
    // const content = Buffer.from(rowsWithFooter.join('\r\n'), 'utf-8');
    // return Buffer.concat([bom, content]);
    return Buffer.from(rowsWithFooter.join('\r\n'), 'latin1');
  }
}
