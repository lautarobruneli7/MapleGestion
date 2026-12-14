import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, count, desc, eq, gte, ilike, inArray, lt, or, SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { clients, commissionAgents, commissions, contacts, opportunities, orders, products, quotes, rejectionReasons, users, Quote } from '../db/schema';

export const OPEN_OPPORTUNITY = ['pendiente', 'enviada'] as const;
const EDITABLE_QUOTE = ['borrador', 'pendiente', 'cotizado', 'enviado'] as const;

export type OpportunityInput = {
  clientId: number;
  contactId: number | null;
  productId: number;
  responsibleId: string | null;
  quoteTypeId?: number | null;
  paymentMethodId?: number | null;
  description: string | null;
  reference: string | null;
  notes: string | null;
};
export type QuoteInput = {
  quantity: number;
  currency: 'ARS' | 'USD';
  amount: string | null;
  vatRate?: string;
  vatExempt?: boolean;
  validUntil: string | null;
  notes: string | null;
};
export type ListFilters = {
  page: number;
  rows: number;
  status?: string;
  from?: string;
  to?: string;
  clientId?: number;
  responsibleId?: string;
  search?: string;
};

const today = () => new Date().toISOString().slice(0, 10);
const isExpired = (q: Pick<Quote, 'validUntil' | 'status'>) =>
  !!q.validUntil && q.validUntil < today() && (q.status === 'cotizado' || q.status === 'enviado');

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

@Injectable()
export class OpportunitiesService {
  constructor(@Inject(DB) private readonly db: Db) {}

  private filters(f: ListFilters, withStatus = true) {
    const where: SQL[] = [];
    if (withStatus && f.status) where.push(eq(opportunities.status, f.status as (typeof opportunities.status.enumValues)[number]));
    if (f.from) where.push(gte(opportunities.createdAt, new Date(f.from)));
    if (f.to) where.push(lt(opportunities.createdAt, new Date(new Date(f.to).getTime() + 86_400_000)));
    if (f.clientId) where.push(eq(opportunities.clientId, f.clientId));
    if (f.responsibleId) where.push(eq(opportunities.responsibleId, f.responsibleId));
    if (f.search) {
      const s = `%${f.search}%`;
      const asId = Number(f.search);
      where.push(
        or(
          ilike(clients.name, s),
          ilike(opportunities.description, s),
          ilike(opportunities.reference, s),
          ilike(products.name, s),
          ...(Number.isInteger(asId) && asId > 0 ? [eq(opportunities.id, asId)] : []),
        )!,
      );
    }
    return where.length ? and(...where) : undefined;
  }

  async list(f: ListFilters) {
    const cond = this.filters(f);
    const responsible = alias(users, 'responsible');
    const rows = await this.db
      .select({
        opp: opportunities,
        client: { id: clients.id, name: clients.name },
        product: { id: products.id, name: products.name },
        responsible: { id: responsible.id, name: responsible.name },
      })
      .from(opportunities)
      .innerJoin(clients, eq(clients.id, opportunities.clientId))
      .innerJoin(products, eq(products.id, opportunities.productId))
      .leftJoin(responsible, eq(responsible.id, opportunities.responsibleId))
      .where(cond)
      .orderBy(desc(opportunities.id))
      .limit(f.rows)
      .offset(f.page * f.rows);
    const [{ total }] = await this.db
      .select({ total: count() })
      .from(opportunities)
      .innerJoin(clients, eq(clients.id, opportunities.clientId))
      .innerJoin(products, eq(products.id, opportunities.productId))
      .where(cond);

    const ids = rows.map((r) => r.opp.id);
    const qs = ids.length ? await this.db.select().from(quotes).where(inArray(quotes.opportunityId, ids)).orderBy(asc(quotes.quantity)) : [];
    const items = rows.map((r) => {
      const own = qs.filter((q) => q.opportunityId === r.opp.id);
      const approved = own.find((q) => q.status === 'aprobado');
      const priced = own.filter((q) => q.amount !== null);
      return {
        ...r.opp,
        client: r.client,
        product: r.product,
        responsible: r.responsible?.id ? r.responsible : null,
        quoteCount: own.length,
        // Precio que se muestra en el listado: el aprobado, o el de la primera cotización con precio.
        price: approved ?? priced[0] ?? null,
      };
    });
    return { items, total };
  }

  async stats(f: ListFilters) {
    const cond = this.filters(f, false);
    const rows = await this.db
      .select({ status: opportunities.status, total: count() })
      .from(opportunities)
      .innerJoin(clients, eq(clients.id, opportunities.clientId))
      .innerJoin(products, eq(products.id, opportunities.productId))
      .where(cond)
      .groupBy(opportunities.status);
    return Object.fromEntries(rows.map((r) => [r.status, r.total]));
  }

  async get(id: number) {
    const responsible = alias(users, 'responsible');
    const creator = alias(users, 'creator');
    const [r] = await this.db
      .select({
        opp: opportunities,
        client: { id: clients.id, name: clients.name, email: clients.email, type: clients.type },
        contact: { id: contacts.id, name: contacts.name, email: contacts.email },
        product: products,
        responsible: { id: responsible.id, name: responsible.name },
        createdBy: { id: creator.id, name: creator.name },
        rejectionReason: { id: rejectionReasons.id, name: rejectionReasons.name },
      })
      .from(opportunities)
      .innerJoin(clients, eq(clients.id, opportunities.clientId))
      .innerJoin(products, eq(products.id, opportunities.productId))
      .innerJoin(creator, eq(creator.id, opportunities.createdById))
      .leftJoin(contacts, eq(contacts.id, opportunities.contactId))
      .leftJoin(responsible, eq(responsible.id, opportunities.responsibleId))
      .leftJoin(rejectionReasons, eq(rejectionReasons.id, opportunities.rejectionReasonId))
      .where(eq(opportunities.id, id));
    if (!r) throw new NotFoundException('Presupuesto inexistente');
    const qs = await this.db.select().from(quotes).where(eq(quotes.opportunityId, id)).orderBy(asc(quotes.quantity), asc(quotes.id));
    const [order] = await this.db.select({ id: orders.id, status: orders.status }).from(orders).where(eq(orders.opportunityId, id));
    return {
      ...r.opp,
      client: r.client,
      contact: r.contact?.id ? r.contact : null,
      product: r.product,
      responsible: r.responsible?.id ? r.responsible : null,
      createdBy: r.createdBy,
      rejectionReason: r.rejectionReason?.id ? r.rejectionReason : null,
      quotes: qs.map((q) => ({ ...q, expired: isExpired(q) })),
      order: order ?? null,
    };
  }

  private async openOpportunity(tx: Tx | Db, id: number) {
    const [o] = await tx.select().from(opportunities).where(eq(opportunities.id, id)).for('update');
    if (!o) throw new NotFoundException('Presupuesto inexistente');
    if (!(OPEN_OPPORTUNITY as readonly string[]).includes(o.status)) {
      throw new ConflictException(`El presupuesto está ${o.status} y no admite cambios`);
    }
    return o;
  }

  private async checkRefs(input: OpportunityInput) {
    const [c] = await this.db.select({ id: clients.id }).from(clients).where(eq(clients.id, input.clientId));
    if (!c) throw new BadRequestException('Cliente inexistente');
    if (input.contactId) {
      const [ct] = await this.db
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.id, input.contactId), eq(contacts.clientId, input.clientId)));
      if (!ct) throw new BadRequestException('El contacto no pertenece al cliente');
    }
    const [p] = await this.db.select().from(products).where(eq(products.id, input.productId));
    if (!p) throw new BadRequestException('Producto inexistente');
    return p;
  }

  async create(input: OpportunityInput, quoteInputs: QuoteInput[], userId: string) {
    const product = await this.checkRefs(input);
    return this.db.transaction(async (tx) => {
      const [o] = await tx
        .insert(opportunities)
        .values({ ...input, responsibleId: input.responsibleId ?? userId, createdById: userId })
        .returning();
      for (const q of quoteInputs) await this.insertQuote(tx, o.id, q, product, userId);
      return o;
    });
  }

  async update(id: number, input: OpportunityInput) {
    await this.checkRefs(input);
    return this.db.transaction(async (tx) => {
      await this.openOpportunity(tx, id);
      const [o] = await tx.update(opportunities).set(input).where(eq(opportunities.id, id)).returning();
      return o;
    });
  }

  private insertQuote(tx: Tx, opportunityId: number, q: QuoteInput, product: typeof products.$inferSelect, userId: string) {
    return tx
      .insert(quotes)
      .values({
        ...q,
        opportunityId,
        vatRate: q.vatRate ?? product.vatRate,
        vatExempt: q.vatExempt ?? product.vatExempt,
        status: q.amount === null ? 'borrador' : 'cotizado',
        createdById: userId,
      })
      .returning();
  }

  async addQuote(id: number, q: QuoteInput, userId: string) {
    return this.db.transaction(async (tx) => {
      const o = await this.openOpportunity(tx, id);
      const [product] = await tx.select().from(products).where(eq(products.id, o.productId));
      const [created] = await this.insertQuote(tx, id, q, product, userId);
      return created;
    });
  }

  async updateQuote(id: number, quoteId: number, q: QuoteInput) {
    return this.db.transaction(async (tx) => {
      await this.openOpportunity(tx, id);
      const [current] = await tx.select().from(quotes).where(and(eq(quotes.id, quoteId), eq(quotes.opportunityId, id)));
      if (!current) throw new NotFoundException('Cotización inexistente');
      if (!(EDITABLE_QUOTE as readonly string[]).includes(current.status)) throw new ConflictException('La cotización no se puede modificar');
      // Si cambia el precio de una cotización ya enviada, vuelve a "cotizado" hasta que se reenvíe.
      const status = q.amount === null ? 'borrador' : 'cotizado';
      const [updated] = await tx.update(quotes).set({ ...q, status }).where(eq(quotes.id, quoteId)).returning();
      return updated;
    });
  }

  async deleteQuote(id: number, quoteId: number) {
    return this.db.transaction(async (tx) => {
      await this.openOpportunity(tx, id);
      const [deleted] = await tx.delete(quotes).where(and(eq(quotes.id, quoteId), eq(quotes.opportunityId, id))).returning();
      if (!deleted) throw new NotFoundException('Cotización inexistente');
      return { ok: true };
    });
  }

  /** Marca como enviado. El envío real por email se agrega en una etapa posterior. */
  async send(id: number) {
    return this.db.transaction(async (tx) => {
      await this.openOpportunity(tx, id);
      const priced = await tx
        .update(quotes)
        .set({ status: 'enviado' })
        .where(and(eq(quotes.opportunityId, id), inArray(quotes.status, ['cotizado', 'enviado'])))
        .returning();
      if (!priced.length) throw new ConflictException('No hay cotizaciones con precio para enviar');
      const [o] = await tx.update(opportunities).set({ status: 'enviada', sentAt: new Date() }).where(eq(opportunities.id, id)).returning();
      return o;
    });
  }

  async approve(id: number, quoteId: number, deliveryDate: string | null, userId: string) {
    return this.db.transaction(async (tx) => {
      const o = await this.openOpportunity(tx, id);
      const [q] = await tx.select().from(quotes).where(and(eq(quotes.id, quoteId), eq(quotes.opportunityId, id)));
      if (!q) throw new NotFoundException('Cotización inexistente');
      if (q.amount === null) throw new ConflictException('La cotización no tiene precio');
      if (!(EDITABLE_QUOTE as readonly string[]).includes(q.status)) throw new ConflictException('La cotización no se puede aprobar');
      if (isExpired(q)) throw new ConflictException('La cotización está vencida');

      await tx.update(quotes).set({ status: 'aprobado' }).where(eq(quotes.id, quoteId));
      await tx
        .update(quotes)
        .set({ status: 'omitido' })
        .where(and(eq(quotes.opportunityId, id), sql`${quotes.id} <> ${quoteId}`, inArray(quotes.status, [...EDITABLE_QUOTE])));
      await tx.update(opportunities).set({ status: 'aprobada', approvedAt: new Date() }).where(eq(opportunities.id, id));
      const [order] = await tx
        .insert(orders)
        .values({
          opportunityId: id,
          quoteId,
          clientId: o.clientId,
          productId: o.productId,
          quantity: q.quantity,
          currency: q.currency,
          amount: q.amount,
          vatRate: q.vatRate,
          vatExempt: q.vatExempt,
          reference: o.reference,
          deliveryDate,
          createdById: userId,
        })
        .returning();
      await this.createCommissions(tx, order, o.responsibleId, o.clientId);
      return order;
    });
  }

  /** Genera la comisión del vendedor responsable y, si el cliente tiene uno, del comisionista externo. */
  private async createCommissions(tx: Tx, order: typeof orders.$inferSelect, sellerId: string | null, clientId: number) {
    const base = Number(order.amount);
    const rows: (typeof commissions.$inferInsert)[] = [];
    if (sellerId) {
      const [s] = await tx.select({ pct: users.commissionPct }).from(users).where(eq(users.id, sellerId));
      if (s && Number(s.pct) > 0) rows.push({ orderId: order.id, userId: sellerId, baseAmount: order.amount, pct: s.pct, amount: ((base * Number(s.pct)) / 100).toFixed(2), currency: order.currency });
    }
    const [c] = await tx
      .select({ agentId: commissionAgents.id, pct: commissionAgents.commissionPct })
      .from(clients)
      .innerJoin(commissionAgents, eq(commissionAgents.id, clients.commissionAgentId))
      .where(eq(clients.id, clientId));
    if (c && Number(c.pct) > 0) rows.push({ orderId: order.id, agentId: c.agentId, baseAmount: order.amount, pct: c.pct, amount: ((base * Number(c.pct)) / 100).toFixed(2), currency: order.currency });
    if (rows.length) await tx.insert(commissions).values(rows);
  }

  async deny(id: number, reasonId: number) {
    const [reason] = await this.db.select().from(rejectionReasons).where(eq(rejectionReasons.id, reasonId));
    if (!reason) throw new BadRequestException('Motivo de rechazo inexistente');
    return this.close(id, 'denegada', 'denegado', reasonId);
  }

  cancel(id: number) {
    return this.close(id, 'cancelada', 'omitido', null);
  }

  private close(id: number, status: 'denegada' | 'cancelada', quoteStatus: 'denegado' | 'omitido', reasonId: number | null) {
    return this.db.transaction(async (tx) => {
      await this.openOpportunity(tx, id);
      await tx.update(quotes).set({ status: quoteStatus }).where(and(eq(quotes.opportunityId, id), inArray(quotes.status, [...EDITABLE_QUOTE])));
      const [o] = await tx.update(opportunities).set({ status, rejectionReasonId: reasonId }).where(eq(opportunities.id, id)).returning();
      return o;
    });
  }
}
