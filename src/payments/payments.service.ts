// src/payments/payments.service.ts

import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
// CORRECCIÓN: PaymentStatus estará disponible tras correr `pnpm prisma migrate dev` o `pnpm prisma generate`
import { OrderStatus, PaymentStatus } from '../../generated/prisma/client.js';
import type { EnvVars } from '../config/env.validation.js'; // CORRECCIÓN: Faltaba importar EnvVars para tipar ConfigService
import { PrismaService } from '../prisma/prisma.service.js';
import { MockpayWebhookDto } from './dto/mockpay-webhook.dto.js';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    // CORRECCIÓN: Usar ConfigService tipado igual que en PrismaService
    private readonly configService: ConfigService<EnvVars, true>,
  ) {}

  // PASO 2 DE LA GUÍA: Crear intención de pago S2S y obtener checkout_url
  async createPaymentIntent(userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, customerId: userId, deletedAt: null },
    });

    if (!order) {
      throw new NotFoundException('Orden no encontrada');
    }

    if (order.status !== OrderStatus.PENDING) {
      throw new BadRequestException(
        `La orden ${order.orderNumber} no está pendiente de pago (Estado: ${order.status})`,
      );
    }

    // CORRECCIÓN: Obtener variables con { infer: true }
    const apiUrl = this.configService.getOrThrow('MOCKPAY_API_URL', { infer: true });
    const secretKey = this.configService.getOrThrow('MOCKPAY_SECRET_KEY', { infer: true });

    const response = await fetch(`${apiUrl}/payments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Number(order.totalProductsAmount),
        currency: 'PEN',
        metadata: {
          order_id: order.id,
          order_number: order.orderNumber,
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      this.logger.error(`Error MockPay (${response.status}): ${errText}`);
      throw new InternalServerErrorException('No se pudo iniciar la sesión de pago con MockPay');
    }

    const data: { id_transaccion: string; checkout_url: string } = await response.json();

    // Guardamos el intento de pago en nuestra nueva tabla
    const transaction = await this.prisma.paymentTransaction.create({
      data: {
        orderId: order.id,
        externalId: data.id_transaccion,
        amount: order.totalProductsAmount,
        currency: 'PEN',
        status: PaymentStatus.PENDING,
        checkoutUrl: data.checkout_url,
      },
    });

    return {
      transactionId: transaction.id,
      externalTransactionId: data.id_transaccion,
      checkoutUrl: data.checkout_url,
    };
  }

  // PASO 4 DE LA GUÍA: Procesar Webhook S2S de MockPay
 async handleMockpayWebhook(payload: MockpayWebhookDto) {
    const orderId = payload.metadata?.order_id;

    if (!orderId) {
      this.logger.warn(`Webhook ${payload.id} ignorado: falta metadata.order_id`);
      return { received: true };
    }

    const isSucceeded =
      payload.event === 'payment.succeeded' || payload.status === 'SUCCEEDED';

    const newPaymentStatus = isSucceeded
      ? PaymentStatus.SUCCEEDED
      : PaymentStatus.FAILED;

    await this.prisma.$transaction(async (tx) => {

      // 1. Verificar si la transacción ya fue procesada (Idempotencia)
      const existingTx = await tx.paymentTransaction.findUnique({
        where: { externalId: payload.id },
      });

      if (existingTx && existingTx.status === PaymentStatus.SUCCEEDED) {
        this.logger.log(`Webhook duplicado ya procesado para transacción ${payload.id}`);
        return;
      }

      // 2. Actualizar o crear registro de transacción con el payload completo
      await tx.paymentTransaction.upsert({
        where: { externalId: payload.id },
        update: {
          status: newPaymentStatus,
          failureReason: payload.failure_reason ?? null,
          rawPayload: payload as any,
        },
        create: {
          orderId,
          externalId: payload.id,
          amount: payload.amount,
          currency: payload.currency,
          status: newPaymentStatus,
          failureReason: payload.failure_reason ?? null,
          rawPayload: payload as any,
        },
      });

      // 3. Si el pago fue exitoso, marcar la Orden como PAID
      if (isSucceeded) {
        await tx.order.update({
          where: { id: orderId },
          data: { status: OrderStatus.PAID },
        });
        this.logger.log(`✅ Orden ${orderId} pagada correctamente (Tx: ${payload.id})`);
      } else {
        this.logger.warn(
          `❌ Pago fallido para Orden ${orderId}. Motivo: ${payload.failure_reason ?? 'Desconocido'}`,
        );
      }
    });

    return { received: true };
  }

  // REVISIÓN: Nuevo método para listar el historial de transacciones y webhooks recibidos
  async getTransactionsHistory(orderId?: string) {
    return this.prisma.paymentTransaction.findMany({
      where: orderId ? { orderId } : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            totalProductsAmount: true,
            customer: {
              select: {
                id: true,
                fullName: true,
                ecorreo: true,
              },
            },
          },
        },
      },
    });
  }
}
