// src/payments/dto/mockpay-webhook.dto.ts

import { IsNumber, IsObject, IsOptional, IsString } from 'class-validator';

export class MockpayWebhookDto {
  @IsString()
  event: string; // "payment.succeeded" | "payment.failed"

  @IsString()
  id: string; // uuid-de-la-transaccion

  @IsNumber()
  amount: number;

  @IsString()
  currency: string;

  @IsString()
  status: string; // "SUCCEEDED" | "FAILED"

  @IsOptional()
  @IsString()
  failure_reason?: string | null;

  @IsObject()
  metadata: {
    order_id?: string;
    [key: string]: any;
  };

  @IsOptional()
  @IsString()
  created_at?: string;
}
