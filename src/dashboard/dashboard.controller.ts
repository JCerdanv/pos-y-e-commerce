// src/dashboard/dashboard.controller.ts

import { Controller, Get, Header, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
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
    summary: '[ADMIN] Obtener KPIs financieros, ganancias netas y alertas de inventario',
  })
  @ApiResponse({
    status: 200,
    description: 'Resumen consolidado de ventas POS, E-commerce, utilidad neta y stock crítico',
  })
  getSummary() {
    return this.dashboardService.getSummary();
  }

  @Get('export/sales-csv')
  @Roles(Role.ADMIN)
  @ApiProduces('text/csv')
  // @Header('Content-Type', 'text/csv; charset=utf-8')
  // review: Cambiar charset a windows-1252 para Excel en español
  @Header('Content-Type', 'text/csv; charset=windows-1252')
  @Header('Content-Disposition', 'attachment; filename="reporte-ventas-pos-ecommerce.csv"')
  @ApiOperation({
    summary: '[ADMIN] Descargar reporte consolidado de ventas y utilidades en CSV para Excel',
  })
  @ApiResponse({ status: 200, description: 'Archivo CSV descargable listo para abrir en Excel' })
  async exportSalesCsv(): Promise<StreamableFile> {
    const buffer = await this.dashboardService.exportSalesCsv();
    return new StreamableFile(buffer);
  }

  @Get('export/inventory-csv')
  @Roles(Role.ADMIN)
  @ApiProduces('text/csv')
  // @Header('Content-Type', 'text/csv; charset=utf-8')
  // review: Cambiar charset a windows-1252 para Excel en español
  @Header('Content-Type', 'text/csv; charset=windows-1252')
  @Header('Content-Disposition', 'attachment; filename="inventario-valorizado.csv"')
  @ApiOperation({
    summary: '[ADMIN] Descargar inventario valorizado actual en CSV para Excel',
  })
  @ApiResponse({ status: 200, description: 'Archivo CSV de inventario descargable' })
  async exportInventoryCsv(): Promise<StreamableFile> {
    const buffer = await this.dashboardService.exportInventoryCsv();
    return new StreamableFile(buffer);
  }

  @Get('audit-logs')
  @Roles(Role.ADMIN)
  @ApiOperation({
     summary: '[ADMIN] Consultar historial de auditoría y eventos del sistema',
  })
  @ApiQuery({ name: 'limit', required: false, example: 50 })
  @ApiQuery({ name: 'method', required: false, example: 'POST' })
  getAuditLogs(
    @Query('limit') limit?: number,
    @Query('method') method?: string,
  ) {
    return this.dashboardService.getAuditLogs(limit ? Number(limit) : 50, method);
  }

  @Get('export/audit-logs-csv')
  @Roles(Role.ADMIN)
  @ApiProduces('text/csv')
  // @Header('Content-Type', 'text/csv; charset=utf-8')
  // review: Cambiar charset a windows-1252 para Excel en español
  @Header('Content-Type', 'text/csv; charset=windows-1252')
  @Header('Content-Disposition', 'attachment; filename="auditoria-eventos-sistema.csv"')
  @ApiOperation({
    summary: '[ADMIN] Descargar bitácora de auditoría del sistema en CSV para Excel',
  })
  @ApiResponse({ status: 200, description: 'Archivo CSV de auditoría descargable' })
  async exportAuditLogsCsv(): Promise<StreamableFile> {
    const buffer = await this.dashboardService.exportAuditLogsCsv();
    return new StreamableFile(buffer);
  }

  @Get('export/summary-csv')
  @Roles(Role.ADMIN)
  @ApiProduces('text/csv')
  // @Header('Content-Type', 'text/csv; charset=utf-8')
  // review: Cambiar charset a windows-1252 para Excel en español
  @Header('Content-Type', 'text/csv; charset=windows-1252')
  @Header('Content-Disposition', 'attachment; filename="resumen-ejecutivo-dashboard.csv"')
  @ApiOperation({
    summary: '[ADMIN] Descargar resumen ejecutivo consolidado (KPIs, utilidad y stock crítico) en CSV',
  })
  @ApiResponse({ status: 200, description: 'Archivo CSV del resumen ejecutivo descargable' })
  async exportSummaryCsv(): Promise<StreamableFile> {
    const buffer = await this.dashboardService.exportSummaryCsv();
    return new StreamableFile(buffer);
  }
}
