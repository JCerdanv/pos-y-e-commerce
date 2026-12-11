// src/app.module.ts

//import { EcommerceController } from './ecommerce/ecommerce.controller.js';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { envValidationSchema } from './config/env.validation.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { UsersModule } from './users/users.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { PosModule } from './pos/pos.module.js';
import { EcommerceModule } from './ecommerce/ecommerce.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor.js';
import { TransformInterceptor } from './common/interceptors/transform.interceptor.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { PaymentsModule } from './payments/payments.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envValidationSchema,      
    }),    
    PrismaModule, 
    AuthModule, 
    UsersModule, 
    CatalogModule, 
    PosModule, 
    EcommerceModule, 
    OrdersModule, DashboardModule,
    PaymentsModule, 
  ],
  controllers: [ AppController ],
  //providers: [ AppService, EcommerceService],
  providers: [
    AppService,
   {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TransformInterceptor,
    },
  ],  
})
export class AppModule {}
