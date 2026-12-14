// src/payments/payments.controller.ts

import {
  Body,
  Controller,
  Get, // REVISIÓN: Importar Get para el historial
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query, // REVISIÓN: Importar Query para filtrar opcionalmente por orderId
  UseGuards,
  UsePipes, // REVISIÓN: Importar UsePipes para evitar rechazo por campos extra en el webhook
  ValidationPipe, // REVISIÓN: Importar ValidationPipe
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery, // REVISIÓN: Documentar query opcional en Swagger
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { MockpayWebhookDto } from './dto/mockpay-webhook.dto.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Payments (MockPay)')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('create-intent/:orderId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '[ADMIN, CASHIER, CUSTOMER] Generar link de pago (checkout_url) en MockPay para una orden' })
  createIntent(
    @CurrentUser() user: any,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    ) {
      return this.paymentsService.createPaymentIntent(user, orderId);
    }
  
    
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: false, transform: true }))
  // review: Cambiar etiqueta de [ADMIN] a [PÚBLICO] para reflejar que es un receptor S2S sin JWT
  @ApiOperation({
    summary: '[PÚBLICO] Webhook S2S que recibe la confirmación asíncrona de MockPay',
    description: 'Endpoint público invocado directamente por los servidores de MockPay (no requiere token JWT).',
  })
  receiveWebhook(@Body() payload: MockpayWebhookDto) {
    return this.paymentsService.handleMockpayWebhook(payload);
  }

  
  // REVISIÓN: Endpoint GET /api/payments/transactions para auditar webhooks en Swagger
  @Get('transactions')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '[ADMIN, CASHIER, CUSTOMER] Listar historial de transacciones y webhooks recibidos de MockPay' })
  @ApiQuery({
    name: 'orderId',
    required: false,
    description: 'Filtrar transacciones por UUID de orden (opcional)',
  })
  getTransactions(
    // review: Inyecta el usuario autenticado para filtrar sus propias transacciones si es CUSTOMER
    @CurrentUser() user: any,
    @Query('orderId', new ParseUUIDPipe({ optional: true })) orderId?: string,
  ) {
    return this.paymentsService.getTransactionsHistory(user, orderId);
  }
}
