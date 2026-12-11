import { BadRequestException, Body, ConflictException, Controller, Get, Inject, NotFoundException, Param, Patch, Put, Query } from '@nestjs/common';
import { and, count, desc, eq, ilike, or, SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { clients, orders, products } from '../db/schema';
import { idParam, optText, pageQuery, parse } from '../common/validation';

const STATUSES = orders.status.enumValues;
type Status = (typeof STATUSES)[number];
const FINAL: Status[] = ['entregado', 'anulado'];

const listQuery = pageQuery.extend({
  status: z.enum(STATUSES).optional(),
  clientId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().max(100).optional(),
  open: z.enum(['true', 'false']).optional(),
});

@Controller('orders')
export class OrdersController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list(@Query() q: unknown) {
    const f = parse(listQuery, q);
    const where: SQL[] = [];
    if (f.status) where.push(eq(orders.status, f.status));
    if (f.clientId) where.push(eq(orders.clientId, f.clientId));
    if (f.open === 'true') where.push(or(...STATUSES.filter((s) => !FINAL.includes(s)).map((s) => eq(orders.status, s)))!);
    if (f.search) {
      const s = `%${f.search}%`;
      const asId = Number(f.search);
      where.push(or(ilike(clients.name, s), ilike(products.name, s), ilike(orders.reference, s), ...(Number.isInteger(asId) && asId > 0 ? [eq(orders.id, asId)] : []))!);
    }
    const cond = where.length ? and(...where) : undefined;
    const base = this.db
      .select({ order: orders, client: { id: clients.id, name: clients.name }, product: { id: products.id, name: products.name } })
      .from(orders)
      .innerJoin(clients, eq(clients.id, orders.clientId))
      .innerJoin(products, eq(products.id, orders.productId))
      .where(cond);
    const [items, [{ total }]] = await Promise.all([
      base.orderBy(desc(orders.priority), desc(orders.id)).limit(f.rows).offset(f.page * f.rows),
      this.db.select({ total: count() }).from(orders).innerJoin(clients, eq(clients.id, orders.clientId)).innerJoin(products, eq(products.id, orders.productId)).where(cond),
    ]);
    return { items: items.map((r) => ({ ...r.order, client: r.client, product: r.product })), total };
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    const [r] = await this.db
      .select({ order: orders, client: { id: clients.id, name: clients.name }, product: { id: products.id, name: products.name } })
      .from(orders)
      .innerJoin(clients, eq(clients.id, orders.clientId))
      .innerJoin(products, eq(products.id, orders.productId))
      .where(eq(orders.id, parse(idParam, id)));
    if (!r) throw new NotFoundException('Orden inexistente');
    return { ...r.order, client: r.client, product: r.product };
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() body: unknown) {
    const data = parse(
      z.object({
        deliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')).transform((v) => v || null),
        priority: z.boolean().default(false),
        reference: optText,
      }),
      body,
    );
    const [o] = await this.db.update(orders).set({ ...data, updatedAt: new Date() }).where(eq(orders.id, parse(idParam, id))).returning();
    if (!o) throw new NotFoundException('Orden inexistente');
    return o;
  }

  /** Cambio de estado. Los estados intermedios son libres; entregado exige terminado y anulado exige motivo. */
  @Patch(':id/status')
  async setStatus(@Param('id') id: string, @Body() body: unknown) {
    const { status, reason } = parse(z.object({ status: z.enum(STATUSES), reason: optText }), body);
    return this.db.transaction(async (tx) => {
      const [o] = await tx.select().from(orders).where(eq(orders.id, parse(idParam, id))).for('update');
      if (!o) throw new NotFoundException('Orden inexistente');
      if (FINAL.includes(o.status)) throw new ConflictException(`La orden ya está ${o.status}`);
      if (status === 'entregado' && o.status !== 'terminado') throw new ConflictException('Solo se puede entregar una orden terminada');
      if (status === 'anulado' && !reason) throw new BadRequestException('Indicá el motivo de anulación');
      const [u] = await tx
        .update(orders)
        .set({ status, cancelReason: status === 'anulado' ? reason : o.cancelReason, updatedAt: new Date() })
        .where(eq(orders.id, o.id))
        .returning();
      return u;
    });
  }
}
