# 🛒 PeruStore POS & E-commerce API

API RESTful empresarial desarrollada con **NestJS**, **Prisma ORM v7** y **PostgreSQL (Supabase)** para la gestión centralizada de **Punto de Venta físico (POS)**, **Tienda en Línea (E-commerce)**, **Pedidos por Redes Sociales**, **Control de Caja** e **Inteligencia de Negocio**.

---

## 🌐 Enlaces del Proyecto

* **API en Producción (Render):** `https://[URL-DE-TU-SERVICIO-EN-RENDER]about:sanitized`
* **Documentación Interactiva (Swagger UI):** `https://[URL-DE-TU-SERVICIO-EN-RENDER]about:sanitized`
* **Repositorio GitHub:** [https://github.com/JCerdanv/pos-y-e-commerce.git](https://github.com/JCerdanv/pos-y-e-commerce.git)

---

## 🎯 Problema y Solución Arquitectónica

Los comercios minoristas que venden simultáneamente en tienda física, web y redes sociales suelen sufrir quiebres de stock, descontrol de caja y falta de visibilidad sobre su rentabilidad real.

Este backend resuelve el problema mediante una **arquitectura modular por capas** con inventario único sincronizado en tiempo real:

1. **Inventario Omnicanal Transaccional:** Tanto las ventas en mostrador (`POST /api/pos/sales`), el *checkout* web (`POST /api/ecommerce/checkout`) como los pedidos de redes sociales (`POST /api/orders/social-media`) operan bajo transacciones atómicas (`prisma.$transaction`), garantizando consistencia de stock y evitando sobreventas.
2. **Seguridad y Control de Acceso (RBAC):** Autenticación unificada mediante **correo electrónico (`ecorreo`) o número de celular**, protegida con **Passport (Local + JWT)** y guardias por rol (`ADMIN`, `CASHIER`, `CUSTOMER`).
3. **Protección de Información Sensible:** La vitrina pública oculta productos agotados y excluye estrictamente el costo de adquisición (`purchaseCost`), reservándolo para cálculos internos de utilidad neta.
4. **Trazabilidad y Auditoría Inmutable:** Implementación de borrado lógico (`deletedAt`, `deletedBy`), registro permanente de contactos frecuentes de mostrador (`customer_contacts`) y bitácora de auditoría HTTP (`audit_logs`) con normalización IPv4.
5. **Reportes Gerenciales Exportables a Excel:** Generación dinámica de archivos CSV con codificación **UTF-8 BOM** y separador `;` listos para abrirse directamente en Microsoft Excel en español.

---

## 🏗️ Stack Tecnológico

* **Framework:** NestJS v12 (TypeScript / ES Modules)
* **ORM & Base de Datos:** Prisma ORM v7 (`@prisma/adapter-pg`) + PostgreSQL (Supabase)
* **Autenticación & Seguridad:** Passport JWT, Passport Local, `bcryptjs`
* **Validación & Configuración:** `class-validator`, `class-transformer`, `Joi` (*Fail-Fast* en variables de entorno)
* **Documentación:** Swagger / OpenAPI 3.0 con indicador visual de sesión JWT y expiración automática

---

## 🗄️ Modelo de Datos (14 Tablas Normalizadas)

El esquema relacional (`prisma/schema.prisma`) está organizado en 5 dominios:

1. **Identidad, Seguridad y Contactos:** `users`, `customer_contacts`, `password_reset_tokens`, `customer_addresses`
2. **Catálogo e Inventario:** `categories`, `products`
3. **Punto de Venta y Arqueo:** `cash_registers`, `pos_sales`, `pos_sale_items`
4. **E-commerce y Logística:** `carts`, `cart_items`, `orders`, `order_items`
5. **Auditoría del Sistema:** `audit_logs` *(tabla inmutable preservada ante reinicios de datos)*

---

## 🔑 Credenciales de Prueba (Datos Iniciales - `seed.ts`)

El script de inicialización carga 3 perfiles operativos, 4 categorías (`AUD`, `PER`, `ACC`, `GAM`), 20 productos con distintos niveles de stock (saludable, crítico y agotado) y operaciones de ejemplo:

| Rol | Correo (`identifier`) | Celular (`identifier`) | Contraseña | Permisos Principales |
| :--- | :--- | :--- | :--- | :--- |
| **ADMIN** (Propietario) | `admin@tienda.com` | `+51999111222` | `Pass123!` | Gestión total, costos, KPIs, auditoría y reportes CSV |
| **CASHIER** (Cajero) | `cajero@tienda.com` | `+51999333444` | `Pass456!` | Apertura/cierre de caja, ventas POS, pedidos redes y logística |
| **CUSTOMER** (Cliente) | `cliente@correo.com` | `+51999555666` | `Pass789!` | Carrito de compras, direcciones de entrega y checkout web |

---

## 🚀 Instalación y Ejecución Local

### 1. Clonar e instalar dependencias
```bash
git clone https://github.com
cd pos-y-e-commerce
pnpm install
```

### 2. Configurar variables de entorno
Crea un archivo `.env` en la raíz del proyecto basado en las siguientes variables (validadas al arranque mediante `Joi`):

```env
NODE_ENV=development
PORT=3000
API_PREFIX=api
CORS_ORIGIN=http://localhost:3000,http://localhost:5173

DATABASE_URL="postgresql://usuario:password@host:5432/postgres"

JWT_SECRET="clave_secreta_de_al_menos_32_caracteres_para_firmar_tokens"
JWT_EXPIRES_IN=8h
BCRYPT_SALT_ROUNDS=10

STORE_NAME="PeruStore POS & E-commerce"
TAX_RATE=0.18
```

### 3. Generar cliente Prisma, migrar y poblar datos
```bash
pnpm prisma generate
node --env-file=.env ./node_modules/prisma/build/index.js migrate dev --name init
pnpm tsx --env-file=.env prisma/seed.ts
```

### 4. Iniciar servidor en desarrollo
```bash
pnpm start:dev
```
Accede a Swagger UI en: **`http://localhost:3000/api/docs`**

---

## 📡 Principales Endpoints de la API

| Módulo | Método | Ruta | Acceso | Descripción |
| :--- | :--- | :--- | :--- | :--- |
| **Auth** | `POST` | `/api/auth/login` | Público | Inicio de sesión con correo o celular |
| **Users** | `POST` | `/api/users/register` | Público | Registro de cliente y vinculación con historial POS |
| **Catalog** | `GET` | `/api/catalog/products` | Público | Vitrina agrupada por categoría (sin costos ni agotados) |
| **Catalog** | `GET` | `/api/catalog/inventory` | `ADMIN`, `CASHIER` | Inventario completo con costos y stock crítico |
| **POS** | `POST` | `/api/pos/registers/open` | `ADMIN`, `CASHIER` | Apertura de turno de caja |
| **POS** | `POST` | `/api/pos/sales` | `ADMIN`, `CASHIER` | Venta en mostrador con deducción atómica de stock |
| **POS** | `POST` | `/api/pos/registers/:id/close` | `ADMIN`, `CASHIER` | Cierre de caja y arqueo (efectivo esperado vs contado) |
| **E-commerce** | `POST` | `/api/ecommerce/cart/items` | Autenticado | Agregar productos al carrito validando stock |
| **E-commerce** | `POST` | `/api/ecommerce/checkout` | Autenticado | Confirmar pedido web (excluye costo de delivery) |
| **Orders** | `POST` | `/api/orders/social-media` | `ADMIN`, `CASHIER` | Registrar pedido manual desde WhatsApp / Facebook |
| **Orders** | `PATCH` | `/api/orders/:id/status` | `ADMIN`, `CASHIER` | Flujo logístico (repone stock si pasa a `CANCELLED`) |
| **Dashboard** | `GET` | `/api/dashboard/summary` | `ADMIN` | KPIs financieros, utilidad neta y alertas de inventario |
| **Dashboard** | `GET` | `/api/dashboard/export/*-csv` | `ADMIN` | Descarga en Excel (Ventas, Inventario, Resumen y Auditoría) |

---

## 👨‍💻 Autor

Desarrollado por **JCerdanv** — Proyecto Final Backend (NestJS + Prisma v7 + PostgreSQL).