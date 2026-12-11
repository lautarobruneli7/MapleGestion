import { Body, Controller, Get, Inject, NotFoundException, Param, Post, Put } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { rejectionReasons, users } from '../db/schema';
import { idParam, parse } from '../common/validation';

const reasonBody = z.object({ name: z.string().trim().min(1).max(200), active: z.boolean().default(true) });

/** Tablas auxiliares del módulo comercial. */
@Controller()
export class CatalogController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get('sellers')
  sellers() {
    return this.db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(eq(users.active, true))
      .orderBy(asc(users.name));
  }

  @Get('rejection-reasons')
  reasons() {
    return this.db.select().from(rejectionReasons).orderBy(asc(rejectionReasons.name));
  }

  @Post('rejection-reasons')
  async createReason(@Body() body: unknown) {
    const [r] = await this.db.insert(rejectionReasons).values(parse(reasonBody, body)).returning();
    return r;
  }

  @Put('rejection-reasons/:id')
  async updateReason(@Param('id') id: string, @Body() body: unknown) {
    const [r] = await this.db.update(rejectionReasons).set(parse(reasonBody, body)).where(eq(rejectionReasons.id, parse(idParam, id))).returning();
    if (!r) throw new NotFoundException('Motivo inexistente');
    return r;
  }
}
