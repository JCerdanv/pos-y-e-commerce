// src/dashboard/dashboard.controller.ts

import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/client.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { DashboardService } from './dashboard.service.js';

@ApiTags('Dashboard Ejecutivo')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('summary')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary: 'Obtener KPIs financieros, ganancias netas y alertas de inventario (Solo ADMIN)',
  })
  @ApiResponse({
    status: 200,
    description: 'Resumen consolidado de ventas POS, E-commerce, utilidad neta y stock crítico',
  })
  getSummary() {
    return this.dashboardService.getSummary();
  }
}
