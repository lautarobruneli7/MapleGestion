import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { and, count, desc, eq, inArray, lt, SQL } from 'drizzle-orm';
import { Notifier } from '../common/notify';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { clients, opportunities, products, quoteEmails, quotes, settings, users } from '../db/schema';
import { OpportunitiesService } from '../opportunities/opportunities.service';
import { DEFAULT_SETTINGS } from '../sistema/sistema.controller';
import { Mailer } from './mailer';

const money = (amount: string, currency: string) =>
  new Intl.NumberFormat('es-AR', { style: 'currency', currency }).format(Number(amount));

@Injectable()
export class QuoteEmailsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly mailer: Mailer,
    private readonly opps: OpportunitiesService,
    private readonly notifier: Notifier,
  ) {}

  private async setting<T>(key: string): Promise<T> {
    const [r] = await this.db.select().from(settings).where(eq(settings.key, key));
    return (r?.value ?? DEFAULT_SETTINGS[key]) as T;
  }

  /** Pone en "vencido" los envíos sin respuesta cuyo plazo pasó. */
  private async expire() {
    await this.db
      .update(quoteEmails)
      .set({ status: 'vencido' })
      .where(and(inArray(quoteEmails.status, ['no_respondido', 'avisado']), lt(quoteEmails.dueAt, new Date())));
  }

  async send(opportunityId: number, input: { recipients: string[]; subject: string; message: string }, userId: string, publicBaseUrl: string) {
    const opp = await this.opps.get(opportunityId);
    const priced = opp.quotes.filter((q) => q.amount !== null && ['cotizado', 'enviado'].includes(q.status) && !q.expired);
    if (!priced.length) throw new ConflictException('No hay cotizaciones con precio para enviar');
    const token = randomBytes(24).toString('base64url');
    const days = await this.setting<number>('quoteEmailDays');
    const from = await this.setting<string>('emailFrom');
    const company = await this.setting<string>('companyName');
    const link = `${publicBaseUrl}/cotizacion/${token}`;
    const lines = priced.map((q) => `- ${q.quantity.toLocaleString('es-AR')} unidades: ${money(q.amount!, q.currency)}${q.vatExempt ? '' : ` + IVA ${Number(q.vatRate)}%`}`);
    const body = `${input.message}\n\n${opp.product.name}${opp.description ? ` - ${opp.description}` : ''}\n${lines.join('\n')}\n\nPodés ver el detalle y responder en: ${link}\n\n${company}`;

    const [email] = await this.db
      .insert(quoteEmails)
      .values({ opportunityId, token, subject: input.subject, body, recipients: input.recipients, dueAt: new Date(Date.now() + days * 86_400_000), sentById: userId })
      .returning();
    try {
      await this.mailer.send({ from, to: input.recipients, subject: input.subject, text: body });
    } catch (e) {
      await this.db.update(quoteEmails).set({ status: 'error', error: (e as Error).message }).where(eq(quoteEmails.id, email.id));
      throw new BadRequestException(`No se pudo enviar el correo: ${(e as Error).message}`);
    }
    await this.opps.send(opportunityId);
    return { ...email, mode: this.mailer.mode, link };
  }

  async list(f: { page: number; rows: number; status?: string; opportunityId?: number }) {
    await this.expire();
    const cond: SQL[] = [];
    if (f.status) cond.push(eq(quoteEmails.status, f.status as (typeof quoteEmails.status.enumValues)[number]));
    if (f.opportunityId) cond.push(eq(quoteEmails.opportunityId, f.opportunityId));
    const where = cond.length ? and(...cond) : undefined;
    const [items, [{ total }], byStatus] = await Promise.all([
      this.db
        .select({
          email: quoteEmails,
          opportunity: { id: opportunities.id, status: opportunities.status },
          client: { id: clients.id, name: clients.name },
          sentBy: { id: users.id, name: users.name },
        })
        .from(quoteEmails)
        .innerJoin(opportunities, eq(opportunities.id, quoteEmails.opportunityId))
        .innerJoin(clients, eq(clients.id, opportunities.clientId))
        .innerJoin(users, eq(users.id, quoteEmails.sentById))
        .where(where)
        .orderBy(desc(quoteEmails.id))
        .limit(f.rows)
        .offset(f.page * f.rows),
      this.db.select({ total: count() }).from(quoteEmails).where(where),
      this.db.select({ status: quoteEmails.status, n: count() }).from(quoteEmails).groupBy(quoteEmails.status),
    ]);
    return {
      items: items.map(({ email: { token: _t, ...e }, ...r }) => ({ ...e, ...r })),
      total,
      byStatus: Object.fromEntries(byStatus.map((b) => [b.status, b.n])),
      mode: this.mailer.mode,
    };
  }

  /** Reenvía el mismo correo como recordatorio y extiende el plazo. */
  async remind(id: number) {
    await this.expire();
    const [e] = await this.db.select().from(quoteEmails).where(eq(quoteEmails.id, id));
    if (!e) throw new NotFoundException('Envío inexistente');
    if (e.status === 'respondido') throw new ConflictException('El cliente ya respondió');
    const days = await this.setting<number>('quoteEmailDays');
    await this.mailer.send({ from: await this.setting<string>('emailFrom'), to: e.recipients, subject: `Recordatorio: ${e.subject}`, text: e.body });
    const [u] = await this.db
      .update(quoteEmails)
      .set({ status: 'avisado', reminderAt: new Date(), dueAt: new Date(Date.now() + days * 86_400_000) })
      .where(eq(quoteEmails.id, id))
      .returning();
    return u;
  }

  // ----- Página pública que ve el cliente -----

  private async byToken(token: string) {
    const [e] = await this.db.select().from(quoteEmails).where(eq(quoteEmails.token, token));
    if (!e) throw new NotFoundException('El enlace no es válido');
    return e;
  }

  async publicView(token: string) {
    await this.expire();
    const e = await this.byToken(token);
    if (!e.viewedAt) await this.db.update(quoteEmails).set({ viewedAt: new Date() }).where(eq(quoteEmails.id, e.id));
    const [o] = await this.db
      .select({ id: opportunities.id, status: opportunities.status, description: opportunities.description, client: clients.name, product: products.name })
      .from(opportunities)
      .innerJoin(clients, eq(clients.id, opportunities.clientId))
      .innerJoin(products, eq(products.id, opportunities.productId))
      .where(eq(opportunities.id, e.opportunityId));
    const qs = await this.db
      .select({ id: quotes.id, quantity: quotes.quantity, amount: quotes.amount, currency: quotes.currency, vatRate: quotes.vatRate, vatExempt: quotes.vatExempt, status: quotes.status, validUntil: quotes.validUntil })
      .from(quotes)
      .where(and(eq(quotes.opportunityId, e.opportunityId), inArray(quotes.status, ['enviado', 'aprobado', 'cotizado'])));
    return {
      company: await this.setting<string>('companyName'),
      opportunity: o,
      quotes: qs.filter((q) => q.amount !== null),
      status: e.status,
      response: e.response,
      canRespond: e.status !== 'respondido' && e.status !== 'vencido' && (o.status === 'pendiente' || o.status === 'enviada'),
    };
  }

  async respond(token: string, input: { action: 'aprobar' | 'rechazar' | 'consultar'; quoteId?: number; comment?: string | null }) {
    const view = await this.publicView(token);
    if (!view.canRespond) throw new ConflictException('Esta cotización ya no admite respuestas');
    const e = await this.byToken(token);
    const [opp] = await this.db.select().from(opportunities).where(eq(opportunities.id, e.opportunityId));
    let summary: string;
    if (input.action === 'aprobar') {
      if (!input.quoteId || !view.quotes.some((q) => q.id === input.quoteId)) throw new BadRequestException('Elegí una de las cantidades cotizadas');
      const order = await this.opps.approve(e.opportunityId, input.quoteId, null, e.sentById);
      summary = `Aprobó la cotización (orden Nº ${order.id})`;
    } else {
      summary = input.action === 'rechazar' ? 'Rechazó la cotización' : 'Hizo una consulta';
    }
    const response = [summary, input.comment].filter(Boolean).join(': ');
    await this.db.update(quoteEmails).set({ status: 'respondido', respondedAt: new Date(), response }).where(eq(quoteEmails.id, e.id));
    await this.notifier.notify(opp.responsibleId ?? e.sentById, `Presupuesto Nº ${opp.id}: respuesta del cliente`, response, `/presupuestos/${opp.id}`);
    return { ok: true, message: summary };
  }
}
