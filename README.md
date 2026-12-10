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

| Método | Ruta              | Descripción                         |
|--------|-------------------|-------------------------------------|
| GET    | `/api/health`     | Estado del servicio                 |
| POST   | `/api/auth/login` | `{ email, password }` → JWT + usuario |
| GET    | `/api/auth/me`    | Usuario actual (Bearer token)       |

## Estructura

```
backend/
  src/db/        esquema, migraciones, seed
  src/auth/      login JWT, guard
  drizzle/       migraciones SQL generadas
frontend/
  src/pages/     Login, Home
docs/
  especificacion-funcional.md
```

Para cambiar el esquema: editar `backend/src/db/schema.ts`, `npm run db:generate` y `npm run db:migrate`.
