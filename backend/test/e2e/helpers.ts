import { ChildProcess, spawn } from 'node:child_process';
import { join } from 'node:path';
import bcrypt from 'bcryptjs';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from '../../src/db/client';
import { users } from '../../src/db/schema';

/**
 * Entorno E2E: base PostgreSQL descartable + la API compilada (dist/) corriendo como proceso aparte.
 * Por seguridad, solo acepta bases cuyo nombre termina en "_test": el reset borra todo el esquema.
 */
export const DB_URL = process.env.TEST_DATABASE_URL ?? 'postgres://gestion:gestion@localhost:5432/gestion_test';
const PORT = Number(process.env.TEST_PORT ?? 3999);
export const BASE = `http://127.0.0.1:${PORT}/api`;
export const ADMIN = { email: 'admin@test.local', password: 'admin-test-123' };

export async function resetDatabase() {
  const name = new URL(DB_URL).pathname.slice(1);
  if (!name.endsWith('_test')) throw new Error(`TEST_DATABASE_URL tiene que apuntar a una base *_test (recibí "${name}")`);
  const { db, pool } = createDb(DB_URL);
  try {
    await pool.query('drop schema if exists drizzle cascade; drop schema public cascade; create schema public;');
    await migrate(db, { migrationsFolder: join(__dirname, '../../drizzle') });
    await db.insert(users).values({ email: ADMIN.email, name: 'Admin', role: 'admin', passwordHash: await bcrypt.hash(ADMIN.password, 4) });
  } finally {
    await pool.end();
  }
}

export async function startApi(): Promise<ChildProcess> {
  const proc = spawn(process.execPath, [join(__dirname, '../../dist/main.js')], {
    env: { ...process.env, DATABASE_URL: DB_URL, PORT: String(PORT), JWT_SECRET: 'secreto-de-pruebas', SMTP_HOST: '', ARCA_CUIT: '', ARCA_CERT: '', ARCA_KEY: '', ARCA_CERT_PATH: '', ARCA_KEY_PATH: '' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${BASE}/health`)).ok) return proc;
    } catch {
      /* todavía arrancando */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  proc.kill();
  throw new Error('La API no arrancó (¿falta npm run build?)');
}

export type Res<T = any> = { status: number; body: T };

export async function api<T = any>(method: string, path: string, token?: string, body?: unknown): Promise<Res<T>> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}

export async function login(email: string, password: string) {
  const r = await api<{ accessToken: string }>('POST', '/auth/login', undefined, { email, password });
  if (r.status !== 200) throw new Error(`login ${email}: ${r.status}`);
  return r.body.accessToken;
}
