// src/users/users.controller.ts

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/client.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { CreateAddressDto } from './dto/create-address.dto.js';
import { CreateStaffDto } from './dto/create-staff.dto.js';
import { RegisterCustomerDto } from './dto/register-customer.dto.js';
import { UpsertContactDto } from './dto/upsert-contact.dto.js';
import { UsersService } from './users.service.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';

@ApiTags('Usuarios, Direcciones y Contactos POS')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post('register')
  @ApiOperation({ summary: 'Registro público inmediato para clientes E-commerce' })
  @ApiResponse({ status: 201, description: 'Cliente registrado y vinculado con historial POS si existía' })
  registerCustomer(@Body() dto: RegisterCustomerDto) {
    return this.usersService.registerCustomer(dto);
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.CASHIER, Role.CUSTOMER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Actualizar mi propio perfil (sin modificar rol)' })
  updateMyProfile(
    @CurrentUser() user: any,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateOwnProfile(user.id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Post('staff')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Crear cuenta de personal ADMIN o CASHIER (Solo ADMIN)' })
  createStaff(@Body() dto: CreateStaffDto) {
    return this.usersService.createStaff(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Get()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Listar todos los usuarios activos (Solo ADMIN)' })
  findAll() {
    return this.usersService.findAll();
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('me/addresses')
  @ApiOperation({ summary: 'Agregar dirección de entrega al perfil del usuario autenticado' })
  addAddress(@CurrentUser() user: any, @Body() dto: CreateAddressDto) {
    return this.usersService.addAddress(user.id, dto);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('me/addresses')
  @ApiOperation({ summary: 'Listar direcciones de entrega del usuario autenticado' })
  getMyAddresses(@CurrentUser() user: any) {
    return this.usersService.getMyAddresses(user.id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Post('pos-contacts')
  @Roles(Role.ADMIN, Role.CASHIER)
  @ApiOperation({ summary: 'Buscar o registrar contacto permanente de cliente en mostrador POS' })
  findOrCreatePosContact(@Body() dto: UpsertContactDto) {
    return this.usersService.findOrCreatePosContact(dto);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('me/contact')
  @ApiOperation({ summary: 'Actualizar correo/celular conservando historial INACTIVE_UPDATED' })
  rotateContact(@CurrentUser() user: any, @Body() dto: UpsertContactDto) {
    return this.usersService.rotateCustomerContact(user.id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Delete(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Desactivar y aplicar Soft Delete a un usuario (Solo ADMIN)' })
  softDelete(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: any) {
    return this.usersService.softDelete(id, admin.id);
  }
}
