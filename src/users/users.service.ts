// src/users/users.service.ts

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import    { ConfigService } from '@nestjs/config';
import    { hash } from 'bcryptjs';
import    { ContactStatus, Role } from '../../generated/prisma/client.js';
import type { EnvVars } from '../config/env.validation.js';
import    { PrismaService } from '../prisma/prisma.service.js';
import    { CreateAddressDto } from './dto/create-address.dto.js';
import    { CreateStaffDto } from './dto/create-staff.dto.js';                                      
import    { RegisterCustomerDto } from './dto/register-customer.dto.js';
import    { UpsertContactDto } from './dto/upsert-contact.dto.js';
import    { UpdateProfileDto } from './dto/update-profile.dto.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<EnvVars, true>,
  ) {}


    // review: Selección reutilizable de direcciones activas para incluir en respuestas de usuario
  private readonly addressSelect = {
    where: { deletedAt: null },
    select: {
      id: true,
      addressLine: true,
      district: true,
      reference: true,
      isDefault: true,
    },
    orderBy: [{ isDefault: 'desc' as const }, { createdAt: 'desc' as const }],
  };

  // review: Consultar perfil propio (/me) incluyendo direcciones
  async getOwnProfile(userId: string) {
    if (!userId) {
      throw new UnauthorizedException('Sesión no válida o token ausente');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        ecorreo: true,
        fullName: true,
        phone: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        addresses: this.addressSelect,
      },
    });

    if (!user || !user.isActive) {
      throw new NotFoundException('Usuario no encontrado');
    }

    return user;
  }


  // 0. actualizar perfil sin cambiar ROL actuales
  async updateOwnProfile(userId: string, dto: UpdateProfileDto) {
    if (!userId) {
      throw new UnauthorizedException('Sesión no válida o token ausente');
    }

    const dataToUpdate: {
      fullName?: string;
      phone?: string;
      password?: string;
    } = {};

    if (dto.fullName !== undefined) dataToUpdate.fullName = dto.fullName.trim();
    if (dto.phone !== undefined) {
      const phoneNorm = dto.phone.trim();
      const phoneInUse = await this.prisma.user.findFirst({
        where: { phone: phoneNorm, id: { not: userId }, deletedAt: null },
      });
      if (phoneInUse) {
        throw new ConflictException('El número de celular ya está asociado a otra cuenta');
      }
      dataToUpdate.phone = phoneNorm;
    }
    if (dto.password !== undefined) {
      const saltRounds = this.configService.get('BCRYPT_SALT_ROUNDS', { infer: true });
      dataToUpdate.password = await hash(dto.password, saltRounds);
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: dataToUpdate,
      select: {
        id: true,
        ecorreo: true,
        fullName: true,
        phone: true,
        role: true,
        isActive: true,
        updatedAt: true,
        // review: Devuelve las direcciones actualizadas también al hacer PATCH /me
        addresses: this.addressSelect,        
      },
    });
  }

  // 1. Registro público inmediato para clientes E-commerce + vinculación omnicanal
  async registerCustomer(dto: RegisterCustomerDto) {
    const ecorreoNorm = dto.ecorreo.toLowerCase().trim();
    const phoneNorm = dto.phone.trim();

    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [{ ecorreo: ecorreoNorm }, { phone: phoneNorm }],
      },
    });

    if (existing) {
      throw new ConflictException('El correo electrónico o celular ya está registrado');
    }

    const saltRounds = this.configService.get('BCRYPT_SALT_ROUNDS', { infer: true });
    const passwordHash = await hash(dto.password, saltRounds);

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          ecorreo: ecorreoNorm,
          phone: phoneNorm,
          password: passwordHash,
          fullName: dto.fullName.trim(),
          role: Role.CUSTOMER,
          ...(dto.addressLine && dto.district
            ? {
                addresses: {
                  create: {
                    addressLine: dto.addressLine.trim(),
                    district: dto.district.trim(),
                    reference: dto.reference?.trim(),
                    isDefault: true,
                  },
                },
              }
            : {}),
        },
        select: {
          id: true,
          ecorreo: true,
          phone: true,
          fullName: true,
          role: true,
          createdAt: true,
          // review: Devuelve la dirección creada si el cliente la envió al registrarse
          addresses: this.addressSelect,          
        },
      });

      // Buscar si ya compró antes en mostrador (POS) como cliente frecuente
      const previousContacts = await tx.customerContact.findMany({
        where: {
          userId: null,
          OR: [{ ecorreo: ecorreoNorm }, { phone: phoneNorm }],
        },
      });

      if (previousContacts.length > 0) {
        await tx.customerContact.updateMany({
          where: { id: { in: previousContacts.map((c) => c.id) } },
          data: { userId: user.id },
        });
      } else {
        await tx.customerContact.create({
          data: {
            userId: user.id,
            ecorreo: ecorreoNorm,
            phone: phoneNorm,
            status: ContactStatus.ACTIVE,
          },
        });
      }

      return user;
    });
  }

  // 2. Creación de personal (ADMIN o CASHIER) exclusivo para el Dueño
  async createStaff(dto: CreateStaffDto) {
    const saltRounds = this.configService.get('BCRYPT_SALT_ROUNDS', { infer: true });
    const passwordHash = await hash(dto.password, saltRounds);

    return this.prisma.user.create({
      data: {
        ecorreo: dto.ecorreo.toLowerCase().trim(),
        phone: dto.phone.trim(),
        password: passwordHash,
        fullName: dto.fullName.trim(),
        role: dto.role,
      },
      select: {
        id: true,
        ecorreo: true,
        phone: true,
        fullName: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });
  }

  // 3. Listar usuarios activos (Admin)
  async findAll() {
    return this.prisma.user.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        ecorreo: true,
        phone: true,
        fullName: true,
        role: true,
        isActive: true,
        createdAt: true,
        // review: Incluye las direcciones activas de cada usuario en el listado Admin
        addresses: this.addressSelect,        
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // 4. Gestión de direcciones de entrega del cliente
  async addAddress(userId: string, dto: CreateAddressDto) {
    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.customerAddress.updateMany({
          where: { userId, deletedAt: null },
          data: { isDefault: false },
        });
      }

      return tx.customerAddress.create({
        data: {
          userId,
          addressLine: dto.addressLine.trim(),
          district: dto.district.trim(),
          reference: dto.reference?.trim(),
          isDefault: dto.isDefault ?? false,
        },
      });
    });
  }

  async getMyAddresses(userId: string) {
    return this.prisma.customerAddress.findMany({
      where: { userId, deletedAt: null },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  // 5. Registro permanente de contactos frecuentes para POS (Nunca se elimina)
  async findOrCreatePosContact(dto: UpsertContactDto) {
    if (!dto.ecorreo && !dto.phone) {
      throw new BadRequestException('Debe proporcionar al menos un correo o celular');
    }

    const ecorreoNorm = dto.ecorreo?.toLowerCase().trim();
    const phoneNorm = dto.phone?.trim();

    const activeContact = await this.prisma.customerContact.findFirst({
      where: {
        status: ContactStatus.ACTIVE,
        OR: [
          ...(ecorreoNorm ? [{ ecorreo: ecorreoNorm }] : []),
          ...(phoneNorm ? [{ phone: phoneNorm }] : []),
        ],
      },
    });

    if (activeContact) {
      return activeContact;
    }

    return this.prisma.customerContact.create({
      data: {
        ecorreo: ecorreoNorm ?? null,
        phone: phoneNorm ?? null,
        status: ContactStatus.ACTIVE,
      },
    });
  }

  // Actualiza contacto marcando el anterior como INACTIVE_UPDATED (trazabilidad permanente)
  async rotateCustomerContact(userId: string, dto: UpsertContactDto) {
    if (!dto.ecorreo && !dto.phone) {
      throw new BadRequestException('Debe indicar el nuevo correo o celular');
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) {
      throw new NotFoundException('Usuario no encontrado');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.customerContact.updateMany({
        where: { userId, status: ContactStatus.ACTIVE },
        data: { status: ContactStatus.INACTIVE_UPDATED },
      });

      const newEcorreo = dto.ecorreo?.toLowerCase().trim() ?? user.ecorreo;
      const newPhone = dto.phone?.trim() ?? user.phone;

      await tx.user.update({
        where: { id: userId },
        data: { ecorreo: newEcorreo, phone: newPhone },
      });

      return tx.customerContact.create({
        data: {
          userId,
          ecorreo: newEcorreo,
          phone: newPhone,
          status: ContactStatus.ACTIVE,
        },
      });
    });
  }

  // 6. Soft Delete de usuario (Admin)
  async softDelete(id: string, adminId: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user || user.deletedAt) {
      throw new NotFoundException('Usuario no encontrado');
    }

    return this.prisma.user.update({
      where: { id },
      data: {
        isActive: false,
        deletedAt: new Date(),
        deletedBy: adminId,
      },
      select: { id: true, ecorreo: true, deletedAt: true },
    });
  }
}
