import 'dotenv/config';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from './client';

async function main() {
  const { db, pool } = createDb();
  await migrate(db, { migrationsFolder: './drizzle' });
  await pool.end();
  console.log('Migraciones aplicadas');
}
main().catch((e) => { console.error(e); process.exit(1); });
