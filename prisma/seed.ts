// Prisma/seed.ts

// Ejecutar con: pnpm tsx --env-file=.env prisma/seed.ts

// • 12 productos con stock saludable (14 a 50): Para registrar ventas en POS y compras web sin restricciones.
// • 4 productos con stock crítico(1, 2, 3 unidades): Ideales para demostrar en vivo cómo al comprar las últimas unidades el stock llega a 0 y el sistema rechaza una segunda compra.
// • 4 productos agotados(stock: 0): Uno en cada categoría(AUD-005, PER-005, ACC-005, GAM-005) para probar de inmediato que la vitrina pública los oculta o bloquea su compra.
// • Datos precargados para el despliegue en Supabase: Cumple directamente con el requisito del jueves de tener usuarios, categorías, inventario, ventas POS y órdenes web listas para la demo.

import { hash } from 'bcryptjs';
import {
  PrismaClient,
  Role,
  ContactStatus,
  PaymentMethod,
  OrderStatus,
  OrderSource,
} from '../generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';

const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
});
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('🔄 Reseteando tablas (conservando audit_logs)...');

  // 1. Limpieza ordenada de hijas a padres (sin tocar audit_logs)
  await prisma.$transaction([
    prisma.paymentTransaction.deleteMany(),  // 1. pagos (hijos de Orders)
    prisma.orderItem.deleteMany(),           // 2. items (hijos de Orders)
    prisma.order.deleteMany(),               // 3. ordens padre 
    prisma.cartItem.deleteMany(),
    prisma.cart.deleteMany(),
    prisma.posSaleItem.deleteMany(),
    prisma.posSale.deleteMany(),
    prisma.cashRegister.deleteMany(),
    prisma.product.deleteMany(),
    prisma.category.deleteMany(),
    prisma.passwordResetToken.deleteMany(),
    prisma.customerAddress.deleteMany(),
    prisma.customerContact.deleteMany(),
    prisma.user.deleteMany(),
  ]);


  const [adminPasswordHash, cashierPasswordHash, customerPasswordHash] =
    await Promise.all([
      hash('Pass123!', 10),
      hash('Pass456!', 10),
      hash('Pass789!', 10),
    ]);

  // 2. Usuarios (Admin, Cajero, Cliente Web)
  const admin = await prisma.user.create({
    data: {
      ecorreo: 'admin@tienda.com',
      phone: '+51999111222',
      password: adminPasswordHash,
      fullName: 'Juan Mendoza (Propietario)',
      role: Role.ADMIN,
    },
  });

  const cashier = await prisma.user.create({
    data: {
      ecorreo: 'cajero@tienda.com',
      phone: '+51999333444',
      password: cashierPasswordHash,
      fullName: 'Julia Torres (Cajera)',
      role: Role.CASHIER,
    },
  });

  const customer = await prisma.user.create({
    data: {
      ecorreo: 'cliente@correo.com',
      phone: '+51999555666',
      password: customerPasswordHash,
      fullName: 'Carlos Silva',
      role: Role.CUSTOMER,
      addresses: {
        create: {
          addressLine: 'Av. Javier Prado Este 1234, Dpto 402',
          district: 'La Victoria',
          reference: 'Frente al parque, edificio gris',
          isDefault: true,
        },
      },
      contacts: {
        create: {
          ecorreo: 'cliente@correo.com',
          phone: '+51999555666',
          status: ContactStatus.ACTIVE,
        },
      },
    },
    include: { addresses: true, contacts: true },
  });

  // Cliente frecuente solo de mostrador (POS, aún sin cuenta web)
  const posWalkInContact = await prisma.customerContact.create({
    data: {
      ecorreo: 'frecuente.pos@correo.com',
      phone: '+51988777666',
      status: ContactStatus.ACTIVE,
    },
  });

  // 3. Cuatro Categorías (AUD, PER, ACC, GAM)
  const [catAud, catPer, catAcc, catGam] = await Promise.all([
    prisma.category.create({
      data: { name: 'Audio (AUD)', description: 'Audífonos, parlantes y micrófonos' },
    }),
    prisma.category.create({
      data: { name: 'Periféricos (PER)', description: 'Teclados, mouses y webcams' },
    }),
    prisma.category.create({
      data: { name: 'Accesorios (ACC)', description: 'Cables, adaptadores y soportes' },
    }),
    prisma.category.create({
      data: { name: 'Gaming (GAM)', description: 'Equipamiento gamer y streaming' },
    }),
  ]);

  // 4. 20 Productos (12 stock saludable, 4 stock crítico, 4 agotados en -005)
  const productsData = [
    // AUDIO (AUD)
    { categoryId: catAud.id, sku: 'AUD-001', name: 'Audífonos Bluetooth ANC Pro', purchaseCost: 120, salePrice: 210, stock: 30 },
    { categoryId: catAud.id, sku: 'AUD-002', name: 'Parlante Portátil IPX7', purchaseCost: 65, salePrice: 115, stock: 22 },
    { categoryId: catAud.id, sku: 'AUD-003', name: 'Micrófono Condensador USB', purchaseCost: 85, salePrice: 150, stock: 18 },
    { categoryId: catAud.id, sku: 'AUD-004', name: 'Audífonos In-Ear Studio', purchaseCost: 40, salePrice: 75, stock: 2 },
    { categoryId: catAud.id, sku: 'AUD-005', name: 'Barra de Sonido Compacta', purchaseCost: 110, salePrice: 195, stock: 0 },

    // PERIFÉRICOS (PER)
    { categoryId: catPer.id, sku: 'PER-001', name: 'Teclado Mecánico Inalámbrico', purchaseCost: 110, salePrice: 185, stock: 25 },
    { categoryId: catPer.id, sku: 'PER-002', name: 'Mouse Ergonómico Vertical', purchaseCost: 45, salePrice: 89.9, stock: 40 },
    { categoryId: catPer.id, sku: 'PER-003', name: 'Webcam Full HD 1080p', purchaseCost: 60, salePrice: 110, stock: 15 },
    { categoryId: catPer.id, sku: 'PER-004', name: 'Teclado Numérico Bluetooth', purchaseCost: 25, salePrice: 49, stock: 1 },
    { categoryId: catPer.id, sku: 'PER-005', name: 'Presentador Láser Inalámbrico', purchaseCost: 30, salePrice: 55, stock: 0 },

    // ACCESORIOS (ACC)
    { categoryId: catAcc.id, sku: 'ACC-001', name: 'Hub USB-C 7 en 1 HDMI', purchaseCost: 50, salePrice: 95, stock: 50 },
    { categoryId: catAcc.id, sku: 'ACC-002', name: 'Soporte Aluminio Laptop', purchaseCost: 30, salePrice: 65, stock: 35 },
    { categoryId: catAcc.id, sku: 'ACC-003', name: 'Cable USB-C Trenzado 2m 100W', purchaseCost: 12, salePrice: 28, stock: 45 },
    { categoryId: catAcc.id, sku: 'ACC-004', name: 'Mochila Antirrobo Laptop 15.6"', purchaseCost: 70, salePrice: 130, stock: 3 },
    { categoryId: catAcc.id, sku: 'ACC-005', name: 'Funda Neopreno Tablet 11"', purchaseCost: 15, salePrice: 35, stock: 0 },

    // GAMING (GAM)
    { categoryId: catGam.id, sku: 'GAM-001', name: 'Mouse Gamer Ultraligero 16K DPI', purchaseCost: 90, salePrice: 165, stock: 20 },
    { categoryId: catGam.id, sku: 'GAM-002', name: 'Headset Gamer 7.1 Surround', purchaseCost: 95, salePrice: 175, stock: 14 },
    { categoryId: catGam.id, sku: 'GAM-003', name: 'Mousepad XXL RGB Antideslizante', purchaseCost: 28, salePrice: 59, stock: 28 },
    { categoryId: catGam.id, sku: 'GAM-004', name: 'Mando Inalámbrico Multiplataforma', purchaseCost: 80, salePrice: 149, stock: 2 },
    { categoryId: catGam.id, sku: 'GAM-005', name: 'Brazo Articulado para Monitor', purchaseCost: 75, salePrice: 140, stock: 0 },
  ];

  const createdProducts = await Promise.all(
    productsData.map((p) => prisma.product.create({ data: p })),
  );

  const prodAud001 = createdProducts.find((p) => p.sku === 'AUD-001')!;
  const prodPer002 = createdProducts.find((p) => p.sku === 'PER-002')!;
  const prodAcc001 = createdProducts.find((p) => p.sku === 'ACC-001')!;

  // 5. Caja abierta y venta POS vinculada al contacto frecuente
  const openRegister = await prisma.cashRegister.create({
    data: {
      cashierId: cashier.id,
      initialAmount: 200.0,
    },
  });

  await prisma.posSale.create({
    data: {
      cashRegisterId: openRegister.id,
      cashierId: cashier.id,
      customerContactId: posWalkInContact.id,
      receiptNumber: 'BOL-0001',
      totalAmount: 210.0,
      paymentMethod: PaymentMethod.QR_TRANSFER,
      items: {
        create: [
          {
            productId: prodAud001.id,
            quantity: 1,
            unitPrice: 210.0,
            subtotal: 210.0,
          },
        ],
      },
    },
  });

  // 6. Órdenes de prueba (1 Web + 1 Redes Sociales con dirección directa)
  await prisma.order.create({
    data: {
      customerId: customer.id,
      addressId: customer.addresses[0].id,
      orderNumber: 'ORD-2026-001',
      totalProductsAmount: 179.8,
      status: OrderStatus.ON_THE_WAY,
      source: OrderSource.WEB,
      notes: 'Entregar en portería',
      items: {
        create: [
          {
            productId: prodPer002.id,
            quantity: 2,
            unitPrice: 89.9,
            subtotal: 179.8,
          },
        ],
      },
    },
  });

  await prisma.order.create({
    data: {
      deliveryAddressText: 'Jr. de la Unión 450, Cercado de Lima',
      recipientName: 'Valeria Gómez (Facebook Marketplace)',
      recipientPhone: '+51977666555',
      orderNumber: 'ORD-2026-002',
      totalProductsAmount: 95.0,
      status: OrderStatus.PAID,
      source: OrderSource.SOCIAL_MEDIA,
      notes: 'Cliente paga envío Servicio Rapi contraentrega',
      items: {
        create: [
          {
            productId: prodAcc001.id,
            quantity: 1,
            unitPrice: 95.0,
            subtotal: 95.0,
          },
        ],
      },
    },
  });

  console.log('✅ Seed completado con éxito:');
  console.log(`   - Admin:   ${admin.ecorreo}    / Pass123!`);
  console.log(`   - Cajero:  ${cashier.ecorreo}  / Pass456!`);
  console.log(`   - Cliente: ${customer.ecorreo} / Pass789!`);
}

main()
  .catch((e) => {
    console.error('> Error en seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });