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
import { OrderStatus, PaymentStatus, Role } from '../../generated/prisma/client.js';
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
  async createPaymentIntent(user: { id: string; role: Role }, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        id: orderId,
        deletedAt: null,
        // review: Si es CUSTOMER solo puede generar link de sus propias órdenes; ADMIN/CASHIER pueden para cualquiera
        ...(user.role === Role.CUSTOMER ? { customerId: user.id } : {}),
      },
    });

    if (!order) {
      throw new NotFoundException('Orden no encontrada');
    }

    if (order.status !== OrderStatus.PENDING) {
      throw new BadRequestException(
        `La orden ${order.orderNumber} no está pendiente de pago (Estado: ${order.status})`,
      );
    }

    // review: Reutiliza el checkoutUrl si ya existe una transacción PENDING previa para esta orden
    const existingPendingTx = await this.prisma.paymentTransaction.findFirst({
      where: {
        orderId: order.id,
        status: PaymentStatus.PENDING,
        checkoutUrl: { not: null },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existingPendingTx) {
      return {
        transactionId: existingPendingTx.id,
        externalTransactionId: existingPendingTx.externalId,
        checkoutUrl: existingPendingTx.checkoutUrl,
        reused: true,
      };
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

    // review: Soporta tanto id_transaccion/checkout_url como id/checkoutUrl de MockPay
    const data: any = await response.json();
    const externalId: string = data.id_transaccion ?? data.id;
    const checkoutUrl: string = data.checkout_url ?? data.checkoutUrl;

    if (!externalId || !checkoutUrl) {
      this.logger.error(`Respuesta inesperada de MockPay: ${JSON.stringify(data)}`);
      throw new InternalServerErrorException('MockPay no devolvió credenciales de cobro válidas');
    }

    // Guardamos el intento de pago en nuestra nueva tabla
    const transaction = await this.prisma.paymentTransaction.create({
      data: {
        orderId: order.id,
        externalId,
        amount: order.totalProductsAmount,
        currency: 'PEN',
        status: PaymentStatus.PENDING,
        checkoutUrl,
      },
    });

    return {
      transactionId: transaction.id,
      externalTransactionId: externalId,
      checkoutUrl,
      reused: false,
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
      // 1. Verificar si la transacción ya fue procesada o la orden ya está pagada/cancelada (Idempotencia)
      const existingTx = await tx.paymentTransaction.findUnique({
        where: { externalId: payload.id },
      });

      if (existingTx && existingTx.status === PaymentStatus.SUCCEEDED) {
        this.logger.log(`Webhook duplicado ya procesado para transacción ${payload.id}`);
        return;
      }

      const currentOrder = await tx.order.findUnique({
        where: { id: orderId },
      });

      if (!currentOrder || currentOrder.status === OrderStatus.PAID || currentOrder.status === OrderStatus.CANCELLED) {
        this.logger.warn(
          `Webhook ${payload.id} ignorado: Orden ${orderId} ya está en estado ${currentOrder?.status ?? 'INEXISTENTE'}`,
        );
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
  async getTransactionsHistory(
    user: { id: string; role: Role },
    orderId?: string,
  ) {
    return this.prisma.paymentTransaction.findMany({
      where: {
        ...(orderId ? { orderId } : {}),
        // review: Si el usuario es CUSTOMER, restringe la consulta únicamente a sus propias órdenes
        ...(user.role === Role.CUSTOMER
          ? { order: { customerId: user.id } }
          : {}),
      },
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
