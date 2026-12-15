import { Body, Controller, Get, Inject, NotFoundException, Param, Post, Put, Query } from '@nestjs/common';
import { and, asc, count, desc, eq, ilike, or, SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { clients, contacts, users } from '../db/schema';
import { ApiZodBody } from '../common/swagger';
import { idParam, optText, pageQuery, parse } from '../common/validation';

const clientBody = z.object({
  type: z.enum(['contacto', 'empresa']),
  name: z.string().trim().min(1).max(200),
  legalName: optText,
  docType: optText,
  docNumber: optText,
  email: z.string().trim().email().optional().nullable().or(z.literal('')).transform((v) => v || null),
  phone: optText,
  mobile: optText,
  address: optText,
  origin: z.enum(['vendedor', 'meta', 'linkedin', 'email', 'tiktok', 'recomendacion', 'web', 'otros']).default('vendedor'),
  sellerId: z.string().uuid().optional().nullable().or(z.literal('')).transform((v) => v || null),
  ivaCondition: z.coerce.number().int().default(5),
  commissionAgentId: z.union([z.null(), z.literal(''), z.coerce.number().int().positive()]).optional().transform((v) => (v ? v : null)),
  paymentMethodId: z.union([z.null(), z.literal(''), z.coerce.number().int().positive()]).optional().transform((v) => (v ? v : null)),
  active: z.boolean().default(true),
  notes: optText,
});

const contactBody = z.object({
  name: z.string().trim().min(1).max(200),
  position: optText,
  email: z.string().trim().email().optional().nullable().or(z.literal('')).transform((v) => v || null),
  phone: optText,
  isDefault: z.boolean().default(false),
  active: z.boolean().default(true),
});

@Controller('clients')
export class ClientsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list(@Query() q: Record<string, string>) {
    const { page, rows } = parse(pageQuery, q);
    const where: SQL[] = [];
    if (q.search) {
      const s = `%${q.search}%`;
      where.push(or(ilike(clients.name, s), ilike(clients.legalName, s), ilike(clients.docNumber, s), ilike(clients.email, s))!);
    }
    if (q.type === 'contacto' || q.type === 'empresa') where.push(eq(clients.type, q.type));
    if (q.active !== 'all') where.push(eq(clients.active, q.active !== 'false'));
    const cond = where.length ? and(...where) : undefined;
    const [items, [{ total }]] = await Promise.all([
      this.db
        .select({ client: clients, seller: { id: users.id, name: users.name } })
        .from(clients)
        .leftJoin(users, eq(users.id, clients.sellerId))
        .where(cond)
        .orderBy(q.sort === 'recent' ? desc(clients.createdAt) : asc(clients.name))
        .limit(rows)
        .offset(page * rows),
      this.db.select({ total: count() }).from(clients).where(cond),
    ]);
    return { items: items.map((r) => ({ ...r.client, seller: r.seller?.id ? r.seller : null })), total };
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    const cid = parse(idParam, id);
    const [c] = await this.db.select().from(clients).where(eq(clients.id, cid));
    if (!c) throw new NotFoundException('Cliente inexistente');
    const cts = await this.db.select().from(contacts).where(eq(contacts.clientId, cid)).orderBy(desc(contacts.isDefault), asc(contacts.name));
    return { ...c, contacts: cts };
  }

  @Post()
  @ApiZodBody(clientBody)
  async create(@Body() body: unknown) {
    const data = parse(clientBody, body);
    const [c] = await this.db.insert(clients).values(data).returning();
    return c;
  }

  @Put(':id')
  @ApiZodBody(clientBody)
  async update(@Param('id') id: string, @Body() body: unknown) {
    const data = parse(clientBody, body);
    const [c] = await this.db.update(clients).set(data).where(eq(clients.id, parse(idParam, id))).returning();
    if (!c) throw new NotFoundException('Cliente inexistente');
    return c;
  }

  @Post(':id/contacts')
  @ApiZodBody(contactBody)
  async addContact(@Param('id') id: string, @Body() body: unknown) {
    const clientId = parse(idParam, id);
    const data = parse(contactBody, body);
    return this.db.transaction(async (tx) => {
      if (data.isDefault) await tx.update(contacts).set({ isDefault: false }).where(eq(contacts.clientId, clientId));
      const [c] = await tx.insert(contacts).values({ ...data, clientId }).returning();
      return c;
    });
  }

  @Put(':id/contacts/:contactId')
  @ApiZodBody(contactBody)
  async updateContact(@Param('id') id: string, @Param('contactId') contactId: string, @Body() body: unknown) {
    const clientId = parse(idParam, id);
    const data = parse(contactBody, body);
    return this.db.transaction(async (tx) => {
      if (data.isDefault) await tx.update(contacts).set({ isDefault: false }).where(eq(contacts.clientId, clientId));
      const [c] = await tx
        .update(contacts)
        .set(data)
        .where(and(eq(contacts.id, parse(idParam, contactId)), eq(contacts.clientId, clientId)))
        .returning();
      if (!c) throw new NotFoundException('Contacto inexistente');
      return c;
    });
  }
}
