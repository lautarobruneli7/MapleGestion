import { Controller, Get, Inject } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { users } from '../db/schema';

/** Tablas auxiliares del módulo comercial. */
@Controller()
export class CatalogController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get('sellers')
  sellers() {
    return this.db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(and(eq(users.active, true), eq(users.isSeller, true)))
      .orderBy(asc(users.name));
  }
}
