import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { createDb } from './client';
import { users } from './schema';

async function main() {
  const email = (process.env.SEED_ADMIN_EMAIL ?? 'admin@gestion.local').toLowerCase();
  const provided = process.env.SEED_ADMIN_PASSWORD;
  const password = provided || randomBytes(12).toString('base64url');
  const { db, pool } = createDb();

  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing.length) {
    console.log(`El usuario seed ${email} ya existe; no se modifica.`);
  } else {
    await db.insert(users).values({
      email,
      name: 'Administrador',
      role: 'admin',
      passwordHash: await bcrypt.hash(password, 12),
    });
    console.log(`Usuario seed creado: ${email}`);
    if (!provided) console.log(`Contraseña generada (se muestra una sola vez): ${password}`);
  }
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
