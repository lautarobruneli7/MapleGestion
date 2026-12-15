# Sistema de gestión

Sistema propio de gestión. Backend NestJS + PostgreSQL (Drizzle ORM), frontend React (Vite).

**Sitio y demo:** https://lautarobruneli7.github.io/MapleGestion/ (portada, documentación y una demo del
frontend con datos ficticios que corre entera en el navegador).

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

Todas las rutas (salvo login, health y la página pública de cotización) requieren `Authorization: Bearer <token>`. El rol `consulta` solo puede leer. El rol y el estado del usuario se verifican en la base en cada pedido: desactivar a alguien o cambiarle el rol rige enseguida. Login y página pública tienen límite de intentos por minuto.

La documentación interactiva (Swagger) queda en `http://localhost:3000/api/docs` (JSON en `/api/docs-json`).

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

Módulos agregados (todos los listados aceptan `page`, `rows` y filtros propios; los ABM estándar soportan `search` y `active`):

| Módulo | Rutas |
|--------|-------|
| Comercial | `/api/payment-methods`, `/api/quote-types` (márgenes del cotizador), `/api/commission-agents`, `/api/quote-templates`, `POST /api/opportunities/:id/email`, `/api/quote-emails` (+ `/:id/remind`), `/api/commissions` (+ `POST /settle`), `/api/stats/commercial` |
| Cotizador | `POST /api/quoter/calculate` (cálculo sin guardar; el resultado se carga en las cotizaciones del presupuesto) |
| Público | `GET /api/public/quotes/:token`, `POST /api/public/quotes/:token/respond` (el cliente aprueba, rechaza o consulta desde el link del email; no requiere sesión) |
| Recursos | `/api/sectors`, `/api/areas`, `/api/machines`, `/api/dies` (troqueles), `/api/cylinders` |
| Stock | `/api/items` (stock, reservado y disponible; `low=true` bajo mínimo), `/api/warehouses`, `/api/suppliers`, `POST /api/stock/receipts` (ingreso con lote), `POST /api/stock/movements` (ajuste, egreso, transferencia), `/api/requisitions` (+ `/:id/confirmar|pedir|consumir|anular`) |
| Producción | `/api/tickets` (+ `reorder`, `/:id/cancel`, `/:id/finish`), `/api/planning`, `/api/my-work`, `/api/sessions` (+ `current`, `start`, `stop`), `/api/job-profiles`, `/api/routine-tasks` |
| Calidad | `/api/incidents` (+ `/:id/status`), `/api/supplier-claims` (+ `/:id/status`) |
| Expedición | `/api/shipments` (+ `pending-orders`, `route`, `/:id/status`), `/api/invoices` (+ `arca-status`, `/:id/authorize`, `/:id/cancel`) |
| Sistema | `/api/users`, `/api/me/password`, `/api/me/job-profiles`, `/api/settings`, `/api/comments/:entity/:id`, `/api/notifications` (+ `read`), `/api/audit`, `GET /api/events?token=` (tiempo real por SSE) |

## Reglas del módulo comercial

- Un presupuesto tiene una o más cotizaciones (una por cantidad). Sin precio queda en `borrador`; con precio, `cotizado`.
- Solo se modifican presupuestos `pendiente` o `enviada`.
- "Marcar como enviado" pasa las cotizaciones con precio a `enviado`. "Enviar por email" además manda un link único: el cliente ve las cotizaciones y responde (aprobar genera la orden). El envío queda en seguimiento (`no_respondido`, `respondido`, `avisado`, `vencido`) según los días configurados.
- Al aprobar se generan las comisiones del vendedor y del comisionista del cliente según sus porcentajes.
- Aprobar una cotización: tiene que tener precio y no estar vencida. Las demás quedan `omitido`, el presupuesto pasa a `aprobada` y se crea la orden en `en_espera` con la cantidad, el precio y el IVA de esa cotización.
- Rechazar exige motivo; las cotizaciones abiertas quedan `denegado`. Cancelar las deja `omitido`.
- Órdenes: los estados intermedios se pueden mover libremente; `entregado` solo desde `terminado`; `anulado` exige motivo. Entregadas y anuladas no cambian más.

## Reglas de los demás módulos

- **Cotizador automático:** a partir del formato final, colores frente/dorso, máquina, papel, chapa, troquel, procesos y extras:
  1. prueba los cortes de la hoja de papel (1×1, 1×2, 2×2…) que entran en el formato máximo de la máquina y calcula las poses por pliego descontando sangrado, pinza y márgenes (con troquel, mandan sus poses);
  2. pliegos = cantidad / poses + demasía (hojas de arranque por pasada + % de tiraje); hojas = pliegos / pliegos por hoja;
  3. costea materiales (hojas y chapas, con conversión de moneda), impresión (preparación + tiraje por costo hora, y clicks en digital), procesos (tiempo de máquina o área, costo por unidad, costo fijo) y extras;
  4. aplica los márgenes por rubro del tipo de cotización y el margen general, y se queda con el corte más barato.
  Los valores por defecto (sangrado, pinza, margen, arranque, demasía) están en Configuración.

- **Stock:** el stock es la suma de movimientos por depósito. Un suministro (material de una orden) se reserva solo si hay disponible; consumir descuenta del depósito y nunca deja stock negativo.
- **Producción:** cada orden se divide en tickets por sector y máquina. Al empezar un ticket desde "Mi trabajo" se abre una sesión de tiempo (una por usuario; empezar otra pausa la anterior). Con algún ticket iniciado la orden pasa a `en_produccion`; con todos terminados, a `terminado` y se avisa al responsable.
- **Calidad:** incidentes con flujo pendiente → análisis → ejecución → verificación → cerrado; cada paso exige causa raíz, acción correctiva y verificación. Reclamos a proveedores con su propio flujo.
- **Expedición:** entregas parciales por orden con packing (bultos) y etiquetas; "entregada" exige quién recibió y, si completa una orden terminada, la marca `entregado`.
- **Facturación ARCA:** la factura se arma en borrador desde órdenes del mismo cliente; la letra sale de la condición de IVA de la empresa y del cliente (A, B o C). "Autorizar" pide el CAE a WSFEv1 (con ticket de WSAA cacheado ~12 h). Para homologación hace falta un certificado de pruebas asociado al CUIT y que el servidor llegue a `wsaahomo.afip.gov.ar` y `wswhomo.afip.gov.ar`.
- **Sistema:** toda operación que modifica datos queda en auditoría y se avisa en tiempo real a las pantallas abiertas, que se recargan solas. Las notificaciones llegan a la campana del encabezado.

## Calidad y tests del backend

```bash
cd backend
npm run typecheck   # TypeScript (código y tests)
npm run lint        # ESLint
npm test            # unitarios: cotizador, facturación, validaciones
npm run test:e2e    # compila y prueba la API real contra PostgreSQL
```

Los E2E usan una base descartable: `TEST_DATABASE_URL` (por defecto `postgres://gestion:gestion@localhost:5432/gestion_test`).
**El test borra y recrea esa base**, por eso solo acepta nombres que terminan en `_test`; nunca apuntarlo a la base de trabajo.
Para crearla con el Docker del proyecto: `docker compose exec db createdb -U gestion gestion_test`.
El workflow `.github/workflows/backend.yml` corre todo esto en cada PR que toca `backend/`.

## GitHub Pages

El workflow `.github/workflows/pages.yml` publica en cada push a `main`:

- `site/`: portada y documentación, generadas desde `README.md` y `docs/*.md` (`node site/build.mjs`).
- `/demo/`: el frontend compilado con `VITE_DEMO=true`. En ese modo `api()` no llama a la API sino a
  `frontend/src/demo/mockApi.ts`, que replica los endpoints y las reglas del backend sobre datos ficticios
  (`demo/seed.ts`) guardados en el `localStorage` del navegador. El build normal no incluye ese código.
  El módulo comercial está simulado con sus reglas; el resto de los módulos usa `demo/generic.ts`, un ABM
  en memoria con respuestas vacías para las pantallas de resumen (no simula stock, producción ni ARCA).

Si cambia una regla de negocio o un endpoint que usa el frontend, hay que reflejarlo en `mockApi.ts`
para que la demo siga siendo fiel. Para probar la demo en local:

```bash
cd frontend && VITE_DEMO=true npm run dev
```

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
  src/demo/      backend simulado para la demo de GitHub Pages
docs/
  especificacion-funcional.md
site/            generador de la portada y docs de GitHub Pages
```

Para cambiar el esquema: editar `backend/src/db/schema.ts`, `npm run db:generate` y `npm run db:migrate`.
