# Sistema de gestión

Sistema propio de gestión. Backend NestJS + PostgreSQL (Drizzle ORM), frontend React (Vite).

## Requisitos

- Node.js 22+
- Docker (para PostgreSQL) o un PostgreSQL 16 local

## Puesta en marcha

```bash
docker compose up -d                 # PostgreSQL en localhost:5432

cd backend
cp .env.example .env                 # completá JWT_SECRET y, si querés, SEED_ADMIN_PASSWORD
npm install
npm run db:migrate                   # crea las tablas
npm run db:seed                      # crea el usuario inicial
npm run dev                          # API en http://localhost:3000/api

cd ../frontend
npm install
npm run dev                          # http://localhost:5173
```

## Usuario seed

`npm run db:seed` crea un usuario administrador con el e-mail de `SEED_ADMIN_EMAIL`
(por defecto `admin@gestion.local`). Si `SEED_ADMIN_PASSWORD` está vacío, genera una
contraseña al azar y la imprime una sola vez en la consola. Es idempotente: si el usuario
ya existe no lo toca.

## API

Todas las rutas (salvo login y health) requieren `Authorization: Bearer <token>`. El rol `consulta` solo puede leer.

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/health` | Estado del servicio |
| POST | `/api/auth/login` | `{ email, password }` → JWT + usuario |
| GET | `/api/auth/me` | Usuario actual |
| GET/POST/PUT | `/api/clients`, `/api/clients/:id` | Clientes (personas y empresas) |
| POST/PUT | `/api/clients/:id/contacts[/:contactId]` | Contactos de un cliente |
| GET/POST/PUT | `/api/products`, `/api/products/:id` | Productos |
| GET | `/api/sellers` | Usuarios asignables como vendedor/responsable |
| GET/POST/PUT | `/api/rejection-reasons` | Motivos de rechazo |
| GET | `/api/opportunities` | Presupuestos (filtros `status`, `from`, `to`, `search`, `clientId`, `page`, `rows`) |
| GET | `/api/opportunities/stats` | Cantidad por estado con los mismos filtros |
| GET/POST/PUT | `/api/opportunities/:id` | Detalle, alta (con cotizaciones iniciales) y edición |
| POST/PUT/DELETE | `/api/opportunities/:id/quotes[/:quoteId]` | Cotizaciones por cantidad |
| POST | `/api/opportunities/:id/send` | Marca como enviado |
| POST | `/api/opportunities/:id/quotes/:quoteId/approve` | Aprueba una cotización y genera la orden |
| POST | `/api/opportunities/:id/deny`, `/cancel` | Rechaza (con motivo) o cancela |
| GET/PUT | `/api/orders`, `/api/orders/:id` | Órdenes |
| PATCH | `/api/orders/:id/status` | Cambio de estado (anular exige motivo) |

## Reglas del módulo comercial

- Un presupuesto tiene una o más cotizaciones (una por cantidad). Sin precio queda en `borrador`; con precio, `cotizado`.
- Solo se modifican presupuestos `pendiente` o `enviada`.
- "Marcar como enviado" pasa las cotizaciones con precio a `enviado` (el envío real por email queda para una etapa posterior).
- Aprobar una cotización: tiene que tener precio y no estar vencida. Las demás quedan `omitido`, el presupuesto pasa a `aprobada` y se crea la orden en `en_espera` con la cantidad, el precio y el IVA de esa cotización.
- Rechazar exige motivo; las cotizaciones abiertas quedan `denegado`. Cancelar las deja `omitido`.
- Órdenes: los estados intermedios se pueden mover libremente; `entregado` solo desde `terminado`; `anulado` exige motivo. Entregadas y anuladas no cambian más.

## Estructura

```
backend/
  src/db/        esquema, migraciones, seed
  src/auth/      login JWT
  src/common/    guard global, validación
  src/clients/ products/ catalog/ opportunities/ orders/   módulo comercial
  drizzle/       migraciones SQL generadas
frontend/
  src/pages/     Login, Presupuestos, Órdenes, Clientes, Productos, Ajustes
docs/
  especificacion-funcional.md
```

Para cambiar el esquema: editar `backend/src/db/schema.ts`, `npm run db:generate` y `npm run db:migrate`.
