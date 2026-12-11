# PeruStore POS & E-Commerce API

Backend híbrido desarrollado con **NestJS**, **Prisma ORM v7** y **PostgreSQL (Supabase)** para gestionar de forma centralizada las operaciones de un **Punto de Venta físico (POS)** y una **Tienda en Línea (E-Commerce)**, con integración Server-to-Server (S2S) hacia **MockPay Sandbox** y confirmación asíncrona mediante **Webhooks**.

* **Repositorio:** `https://github.com/JCerdanv/pos-y-e-commerce`
* **API en Producción (Render):** `https://pos-e-commerce-d6t5.onrender.com/api`
* **Documentación Interactiva (Swagger UI):** `https://pos-e-commerce-d6t5.onrender.com/api/docs`

---

## 1. Stack Tecnológico

* **Framework:** NestJS (Node.js + TypeScript)
* **Base de Datos y ORM:** PostgreSQL (Supabase) + Prisma v7 (`@prisma/adapter-pg`)
* **Autenticación y Seguridad:** JWT (`@nestjs/jwt`, Passport), `bcryptjs`, RBAC (`RolesGuard` con roles `ADMIN`, `CASHIER`, `CUSTOMER`), `ValidationPipe` estricto y `Joi` para validación de variables de entorno.
* **Pasarela de Pagos:** MockPay Sandbox (Checkout Alojado + Webhooks asíncronos S2S).
* **Documentación:** Swagger UI (`@nestjs/swagger`) personalizado con auto-autorización JWT, selector rápido de sesiones aisladas por usuario, filtro dinámico por rol y seguimiento de carritos/órdenes pendientes.

---

## 2. Arquitectura y Módulos del Sistema

El modelo relacional consta de **14 tablas** y **7 enums** organizados en cinco dominios funcionales:

1. **Identidad, Usuarios y Seguridad (`AuthModule`, `UsersModule`):**
   * Registro público exclusivo para clientes (`POST /api/users/register`) y creación controlada de personal (`ADMIN`, `CASHIER`) solo por administradores.
   * Edición segura de perfil propio (`PATCH /api/users/me`) sin posibilidad de escalar privilegios (`role` e `isActive` bloqueados).
   * Gestión de direcciones de entrega (`CustomerAddress`) y contactos permanentes (`CustomerContact`) para clientes frecuentes de mostrador.
   * Recuperación de contraseña mediante tokens temporales (`PasswordResetToken`).
2. **Catálogo e Inventario Centralizado (`CatalogModule`):**
   * Gestión de categorías (`AUD`, `PER`, `ACC`, `GAM`) y productos con control de stock en tiempo real compartidos entre POS y E-Commerce.
3. **Punto de Venta Físico y Caja (`PosModule`):**
   * Apertura y cierre de turnos de caja (`CashRegister`) con arqueo de efectivo (`initialAmount`, `expectedAmount`, `actualAmount`).
   * Registro de ventas presenciales (`PosSale`) con descuento atómico de inventario y emisión de comprobantes (`BOL-XXXX`).
4. **Carrito, E-Commerce y Logística (`EcommerceModule`, `OrdersModule`):**
   * Carrito persistente por usuario (`Cart` / `CartItem`) con validación de disponibilidad.
   * Supervisión administrativa de carritos activos o en proceso (`GET /api/ecommerce/carts/active` exclusivo para `ADMIN`).
   * Generación de órdenes web (`OrderSource.WEB`) y pedidos de redes sociales (`OrderSource.SOCIAL_MEDIA`) con seguimiento de estados (`PENDING`, `PAID`, `ON_THE_WAY`, `DELIVERED`, `CANCELLED`).
5. **Pasarela de Pagos y Auditoría (`PaymentsModule`, `DashboardModule`):**
   * Creación de intenciones de pago (`POST /api/payments/create-intent/:orderId`) con **reutilización automática de `checkoutUrl`** si ya existe una transacción `PENDING` para evitar cobros duplicados.
   * Receptor público de notificaciones asíncronas (`POST /api/payments/webhook`) con idempotencia, actualización de orden a `PAID` y descuento transaccional de stock.
   * Auditoría completa de peticiones HTTP (`AuditLog`) y reportes ejecutivos en `DashboardModule`.

---

## 3. Credenciales de Prueba (Seed)

Al ejecutar el seed (`pnpm prisma db seed`), se precargan tres cuentas listas para probar cada nivel de acceso:

| Rol | Correo (`identifier`) | Contraseña | Permisos Principales |
| :--- | :--- | :--- | :--- |
| **ADMIN** | `admin@tienda.com` | `Pass000!` | Control total: usuarios, personal, catálogo, costos, carritos activos, órdenes y dashboard. |
| **CASHIER** | `cajero@tienda.com` | `Pass111!` | Apertura/cierre de caja, ventas en POS, despacho de órdenes y pedidos por redes sociales. |
| **CUSTOMER** | `cliente@correo.com` | `Pass222!` | Vitrina pública, carrito, direcciones, checkout web, historial propio y pagos online. |

---

## 4. Variables de Entorno

Crea un archivo `.env` en la raíz del proyecto basado en la siguiente estructura:

```env
# Servidor
PORT=3000
NODE_ENV=development
API_PREFIX=api

# Base de Datos PostgreSQL (Supabase)
DATABASE_URL="postgresql://USUARIO:PASSWORD@HOST:5432/postgres?schema=public"

# Seguridad JWT y Hashing
JWT_SECRET="tu_clave_secreta_jwt"
JWT_EXPIRES_IN="8h"
BCRYPT_SALT_ROUNDS=10

# Integración Pasarela MockPay Sandbox
MOCKPAY_API_URL="https://api-mock-payment.funvaltech.cloud/api/v1"
MOCKPAY_SECRET_KEY="sk_sandbox_tu_llave_privada"
```

---

## 5. Instalación y Ejecución Local

```bash
# 1. Instalar dependencias
pnpm install

# 2. Ejecutar migraciones y generar cliente Prisma v7
pnpm prisma migrate deploy
pnpm prisma generate

# 3. Poblar datos iniciales (opcional)
pnpm tsx --env-file=.env prisma/seed.ts

# 4. Compilar y ejecutar en modo desarrollo
pnpm build
pnpm start:dev
```

Una vez iniciado, accede a la documentación interactiva en `http://localhost:3000/api/docs`.

---

## 6. Flujo de Integración y Pruebas con MockPay Sandbox

1. **Crear Orden (`POST /api/ecommerce/checkout`):** El cliente confirma su carrito y genera una orden en estado `PENDING`.
2. **Generar Intención de Pago (`POST /api/payments/create-intent/:orderId`):** El backend solicita el link a MockPay enviando el `order_id` en `metadata` y guarda la transacción en `payment_transactions`. Si ya existe un intento `PENDING`, devuelve el mismo `checkoutUrl` (`reused: true`).
3. **Procesar Pago en Checkout Alojado:** El cliente abre el `checkoutUrl` en su navegador e ingresa una tarjeta de prueba:
   * **Pago Exitoso:** `4242 4242 4242 4242` (cualquier fecha futura y CVV).
   * **Fondos Insuficientes:** `4000 0000 0000 0002`.
4. **Confirmación Asíncrona (`POST /api/payments/webhook`):** Tras 2 segundos de latencia simulada, MockPay notifica al servidor. Si el estado es `SUCCEEDED`, Prisma ejecuta una transacción atómica que marca el pago como `SUCCEEDED`, actualiza la orden a `PAID` y descuenta el stock de los productos.

---

## 👨‍💻 Autor

Desarrollado por **JCerdanv** — Proyecto Final Backend (NestJS + Prisma v7 + PostgreSQL).