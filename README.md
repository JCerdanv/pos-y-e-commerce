# PeruStore POS & E-Commerce API

Backend híbrido desarrollado con **NestJS**, **Prisma ORM v7** y **PostgreSQL (Supabase)** para gestionar de forma centralizada las operaciones de un **Punto de Venta físico (POS)** y una **Tienda en Línea (E-Commerce)**, con integración Server-to-Server (S2S) hacia **MockPay Sandbox** y confirmación asíncrona mediante **Webhooks**.

* **Repositorio:** `https://github.com/JCerdanv/pos-y-e-commerce`
* **API en Producción (Render):** `https://pos-e-commerce-d6t5.onrender.com/api`
* **Documentación Interactiva (Swagger UI):** `https://pos-e-commerce-d6t5.onrender.com/api/docs`

---

## 1. Stack Tecnológico

* **Framework:** NestJS v12 (Node.js >= 24 + TypeScript)
* **Base de Datos y ORM:** PostgreSQL (Supabase) + Prisma v7 (`@prisma/adapter-pg`)
* **Autenticación y Seguridad:** JWT (`@nestjs/jwt`, Passport Local/JWT), `bcryptjs`, RBAC (`RolesGuard` con roles `ADMIN`, `CASHIER`, `CUSTOMER`), `ValidationPipe` estricto y `Joi` para validación de variables de entorno.
* **Pasarela de Pagos:** MockPay Sandbox (Checkout Alojado + Webhooks asíncronos S2S idempotentes).
* **Documentación:** Swagger UI (`@nestjs/swagger`) personalizado con auto-autorización JWT, selector rápido de sesiones aisladas por usuario, filtro dinámico por rol, autocompletado de direcciones/checkout y seguimiento de carritos u órdenes pendientes.

---

## 2. Arquitectura y Módulos del Sistema

El modelo relacional consta de **15 tablas** y **8 enums** organizados en cinco dominios funcionales:

1. **Identidad, Usuarios y Seguridad (`AuthModule`, `UsersModule` — 4 tablas):**
   * Registro público exclusivo para clientes (`POST /api/users/register`) con vinculación automática de historial POS previo, y creación controlada de personal (`ADMIN`, `CASHIER`) solo por administradores.
   * Consulta (`GET /api/users/me`) y edición segura de perfil propio (`PATCH /api/users/me`) sin posibilidad de escalar privilegios.
   * Gestión de direcciones de entrega (`CustomerAddress`) y contactos permanentes (`CustomerContact` con historial `INACTIVE_UPDATED`) para clientes frecuentes de mostrador.
   * Recuperación de contraseña mediante tokens temporales (`PasswordResetToken`).
2. **Catálogo e Inventario Centralizado (`CatalogModule` — 2 tablas):**
   * Gestión de categorías (`AUD`, `PER`, `ACC`, `GAM`) y productos con control de stock en tiempo real compartidos entre POS y E-Commerce, validando que el precio de venta nunca sea inferior al costo de adquisición.
3. **Punto de Venta Físico y Caja (`PosModule` — 3 tablas):**
   * Apertura y cierre de turnos de caja (`CashRegister`) con arqueo de efectivo (`initialAmount`, `expectedAmount`, `actualAmount` separando efectivo de pagos digitales).
   * Registro de ventas presenciales (`PosSale`) con descuento atómico de inventario a nivel de fila y correlativos respaldados por secuencias nativas de PostgreSQL (`BOL-XXXX`).
4. **Carrito, E-Commerce y Logística (`EcommerceModule`, `OrdersModule` — 4 tablas):**
   * Carrito persistente por usuario (`Cart` / `CartItem`) con validación de disponibilidad y supervisión administrativa de carritos activos (`GET /api/ecommerce/carts/active` exclusivo para `ADMIN`).
   * Generación de órdenes web (`OrderSource.WEB`) y pedidos de redes sociales (`OrderSource.SOCIAL_MEDIA`) sin costo de envío (delivery tercerizado), correlativos secuenciales (`ORD-YYYY-XXXX`) y máquina de estados estricta (`PENDING` -> `PAID` -> `ON_THE_WAY` -> `DELIVERED` / `CANCELLED`).
   * Cancelación directa por el cliente en órdenes pendientes (`PATCH /api/orders/:id/cancel`) o por personal (`PATCH /api/orders/:id/status`) con reposición automática y transaccional de stock.
5. **Auditoría y Pasarela de Pagos (`PaymentsModule`, `DashboardModule` — 2 tablas):**
   * Creación de intenciones de pago (`POST /api/payments/create-intent/:orderId`) con **reutilización automática de `checkoutUrl`** si ya existe una transacción `PENDING` para evitar cobros duplicados.
   * Receptor público de notificaciones asíncronas (`POST /api/payments/webhook`) con control de idempotencia y protección contra webhooks tardíos.
   * Auditoría completa de peticiones HTTP (`AuditLog`), KPIs de rentabilidad neta, alertas de bajo stock y exportaciones CSV compatibles con Excel en español (`Windows-1252`).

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

1. **Crear Orden (`POST /api/ecommerce/checkout`):** El cliente confirma su carrito, genera una orden en estado `PENDING` y reserva el stock de forma atómica en PostgreSQL.
2. **Generar Intención de Pago (`POST /api/payments/create-intent/:orderId`):** El backend solicita el link a MockPay enviando el `order_id` en `metadata` y guarda la transacción en `payment_transactions`. Si ya existe un intento `PENDING`, devuelve el mismo `checkoutUrl` (`reused: true`).
3. **Procesar Pago en Checkout Alojado:** El cliente abre el `checkoutUrl` en su navegador e ingresa una tarjeta de prueba:
   * **Pago Exitoso:** `4242 4242 4242 4242` (cualquier fecha futura y CVV).
   * **Fondos Insuficientes:** `4000 0000 0000 0002` (si la orden se cancela posteriormente mediante `PATCH /api/orders/:id/cancel`, el stock reservado se libera automáticamente).
4. **Confirmación Asíncrona (`POST /api/payments/webhook`):** Tras recibir la notificación de MockPay, si el estado es `SUCCEEDED`, Prisma ejecuta una transacción idempotente que registra el pago como `SUCCEEDED` y actualiza la orden a `PAID` para su despacho logístico.

---

## 👨‍💻 Autor

Desarrollado por **JCerdanv** — Proyecto Final Backend (NestJS + Prisma v7 + PostgreSQL).