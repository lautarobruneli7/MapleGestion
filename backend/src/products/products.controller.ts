import { Body, Controller, Get, Inject, NotFoundException, Param, Post, Put, Query } from '@nestjs/common';
import { and, asc, count, eq, ilike, SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { products } from '../db/schema';
import { ApiZodBody } from '../common/swagger';
import { idParam, optText, pageQuery, parse } from '../common/validation';

const productBody = z.object({
  name: z.string().trim().min(1).max(200),
  description: optText,
  vatRate: z.coerce.number().min(0).max(100).default(21).transform(String),
  vatExempt: z.boolean().default(false),
  active: z.boolean().default(true),
});

@Controller('products')
export class ProductsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list(@Query() q: Record<string, string>) {
    const { page, rows } = parse(pageQuery, q);
    const where: SQL[] = [];
    if (q.search) where.push(ilike(products.name, `%${q.search}%`));
    if (q.active !== 'all') where.push(eq(products.active, q.active !== 'false'));
    const cond = where.length ? and(...where) : undefined;
    const [items, [{ total }]] = await Promise.all([
      this.db.select().from(products).where(cond).orderBy(asc(products.name)).limit(rows).offset(page * rows),
      this.db.select({ total: count() }).from(products).where(cond),
    ]);
    return { items, total };
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    const [p] = await this.db.select().from(products).where(eq(products.id, parse(idParam, id)));
    if (!p) throw new NotFoundException('Producto inexistente');
    return p;
  }

  @Post()
  @ApiZodBody(productBody)
  async create(@Body() body: unknown) {
    const [p] = await this.db.insert(products).values(parse(productBody, body)).returning();
    return p;
  }

  @Put(':id')
  @ApiZodBody(productBody)
  async update(@Param('id') id: string, @Body() body: unknown) {
    const [p] = await this.db.update(products).set(parse(productBody, body)).where(eq(products.id, parse(idParam, id))).returning();
    if (!p) throw new NotFoundException('Producto inexistente');
    return p;
  }
}
