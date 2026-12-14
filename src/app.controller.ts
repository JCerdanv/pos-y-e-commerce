import { Controller, Get } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiOperation({ summary: '[PÚBLICO] Verificar estado de salud de la API' })
  getInfo() {
    return this.appService.getInfo();
  }
}
