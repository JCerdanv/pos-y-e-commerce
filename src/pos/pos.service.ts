// src/pos/pos.service.ts

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CashRegisterStatus, PaymentMethod } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CloseRegisterDto } from './dto/close-register.dto.js';
import { CreatePosSaleDto } from './dto/create-pos-sale.dto.js';
import { OpenRegisterDto } from './dto/open-register.dto.js';
import { randomUUID } from 'node:crypto';

@Injectable()
export class PosService {
  constructor(private readonly prisma: PrismaService) {}

  // 1. Abrir caja para el cajero autenticado
  async openRegister(cashierId: string, dto: OpenRegisterDto) {
    const existingOpen = await this.prisma.cashRegister.findFirst({
      where: {
        cashierId,
        status: CashRegisterStatus.OPEN,
        deletedAt: null,
      },
    });

    if (existingOpen) {
      throw new ConflictException(
        'Ya tienes una caja abierta. Debes cerrarla antes de abrir una nueva.',
      );
    }

    return this.prisma.cashRegister.create({
      data: {
        cashierId,
        initialAmount: dto.initialAmount,
        status: CashRegisterStatus.OPEN,
      },
    });
  }

  // Consultar caja abierta actual del cajero
  async getCurrentRegister(cashierId: string) {
    const register = await this.prisma.cashRegister.findFirst({
      where: {
        cashierId,
        status: CashRegisterStatus.OPEN,
        deletedAt: null,
      },
      include: {
        posSales: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!register) {
      throw new NotFoundException('No tienes ninguna caja abierta en este momento');
    }

    return register;
  }

  // 2. Registrar venta POS con deducción transaccional de stock
  async createSale(cashierId: string, dto: CreatePosSaleDto) {
    return this.prisma.$transaction(async (tx) => {
      // A. Verificar que el cajero tenga una caja abierta
      const openRegister = await tx.cashRegister.findFirst({
        where: {
          cashierId,
          status: CashRegisterStatus.OPEN,
          deletedAt: null,
        },
      });

      if (!openRegister) {
        throw new BadRequestException(
          'Debe abrir una caja antes de registrar ventas en mostrador',
        );
      }

      // B. Agrupar cantidades si enviaron el mismo producto repetido en el array
      const quantityByProduct = new Map<string, number>();
      for (const item of dto.items) {
        quantityByProduct.set(
          item.productId,
          (quantityByProduct.get(item.productId) ?? 0) + item.quantity,
        );
      }

      // C. Validar existencia, estado activo y stock suficiente de cada producto
      let totalAmount = 0;
      const saleItemsData: Array<{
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
            `Stock insuficiente para "${product.name}" (SKU: ${product.sku}). Disponible: ${product.stock}, solicitado: ${quantity}`,
          );
        }

        const unitPrice = Number(product.salePrice);
        const subtotal = Number((unitPrice * quantity).toFixed(2));
        totalAmount = Number((totalAmount + subtotal).toFixed(2));

        saleItemsData.push({
          productId,
          quantity,
          unitPrice,
          subtotal,
        });
      }

      
      // D. Crear venta con folio temporal y formatear BOL-XXXX usando el seqNum generado por PostgreSQL
      const createdSale = await tx.posSale.create({
        data: {
          cashRegisterId: openRegister.id,
          cashierId,
          customerContactId: dto.customerContactId ?? null,
          receiptNumber: `TEMP-${randomUUID().slice(0, 18)}`,
          totalAmount,
          paymentMethod: dto.paymentMethod,
          items: {
            create: saleItemsData,
          },
        },
      });

      const receiptNumber = `BOL-${String(createdSale.seqNum).padStart(4, '0')}`;

      return tx.posSale.update({
        where: { id: createdSale.id },
        data: { receiptNumber },
        include: {
          items: {
            include: { product: { select: { sku: true, name: true } } },
          },
          customerContact: true,
        },
      });
    });
  }

  // 3. Cierre y arqueo de caja
  async closeRegister(registerId: string, cashierId: string, dto: CloseRegisterDto) {
    const register = await this.prisma.cashRegister.findUnique({
      where: { id: registerId },
      include: {
        posSales: { where: { deletedAt: null } },
      },
    });

    if (!register || register.deletedAt) {
      throw new NotFoundException('Caja no encontrada');
    }

    if (register.cashierId !== cashierId) {
      throw new BadRequestException('Solo el cajero que abrió esta caja puede cerrarla');
    }

    if (register.status === CashRegisterStatus.CLOSED) {
      throw new ConflictException('Esta caja ya se encuentra cerrada');
    }

    // Sumar solo las ventas cobradas en efectivo (CASH) al monto inicial
    const cashSalesTotal = register.posSales
      .filter((s) => s.paymentMethod === PaymentMethod.CASH)
      .reduce((acc, s) => acc + Number(s.totalAmount), 0);

    const digitalSalesTotal = register.posSales
      .filter((s) => s.paymentMethod !== PaymentMethod.CASH)
      .reduce((acc, s) => acc + Number(s.totalAmount), 0);

    const expectedAmount = Number(
      (Number(register.initialAmount) + cashSalesTotal).toFixed(2),
    );
    const difference = Number((dto.actualAmount - expectedAmount).toFixed(2));

    const closed = await this.prisma.cashRegister.update({
      where: { id: registerId },
      data: {
        closedAt: new Date(),
        expectedAmount,
        actualAmount: dto.actualAmount,
        status: CashRegisterStatus.CLOSED,
      },
    });

    return {
      ...closed,
      summary: {
        initialAmount: Number(register.initialAmount),
        cashSalesTotal: Number(cashSalesTotal.toFixed(2)),
        digitalSalesTotal: Number(digitalSalesTotal.toFixed(2)),
        expectedCashInDrawer: expectedAmount,
        actualCashCounted: dto.actualAmount,
        difference, // 0 = cuadrado, > 0 = sobrante, < 0 = faltante
      },
    };
  }
}
