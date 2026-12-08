import { Module } from '@nestjs/common';
import { EcommerceController } from './ecommerce.controller.js';
import { EcommerceService } from './ecommerce.service.js';

@Module({
  controllers: [EcommerceController],
  providers: [EcommerceService]
})
export class EcommerceModule {}
