import { BadRequestException, Body, ConflictException, Controller, Get, Inject, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { and, count, desc, eq, gte, inArray, lt, SQL, sql, sum } from 'drizzle-orm';
import { z } from 'zod';
import { Auth } from '../common/auth.decorator';
import { AuthInfo, Public } from '../common/auth.guard';
import { idParam, pageQuery, parse } from '../common/validation';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { clients, commissionAgents, commissions, opportunities, orders, quotes, users } from '../db/schema';
import { QuoteEmailsService } from './quote-emails.service';
import { queryEnum, queryInt, queryUuid } from '../common/query';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

@Controller()
export class ComercialExtraController {
  constructor(@Inject(DB) private readonly db: Db, private readonly emails: QuoteEmailsService) {}

  // ----- Envíos por email -----
  @Post('opportunities/:id/email')
  sendEmail(@Param('id') id: string, @Body() body: unknown, @Auth() a: AuthInfo, @Req() req: { headers: Record<string, string> }) {
    const data = parse(
      z.object({
        recipients: z.array(z.string().trim().email()).min(1, 'Indicá al menos un destinatario').max(10),
        subject: z.string().trim().min(1).max(200),
        message: z.string().trim().max(5000).default(''),
      }),
      body,
    );
    const base = process.env.PUBLIC_URL ?? req.headers.origin ?? 'http://localhost:5173';
    return this.emails.send(parse(idParam, id), data, a.sub, base);
  }

  @Get('quote-emails')
  listEmails(@Query() q: unknown) {
    return this.emails.list(parse(pageQuery.extend({ status: z.string().optional(), opportunityId: z.coerce.number().int().optional() }), q));
  }

  @Post('quote-emails/:id/remind')
  remind(@Param('id') id: string) {
    return this.emails.remind(parse(idParam, id));
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('public/quotes/:token')
  publicQuote(@Param('token') token: string) {
    return this.emails.publicView(token);
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('public/quotes/:token/respond')
  publicRespond(@Param('token') token: string, @Body() body: unknown) {
    return this.emails.respond(
      token,
      parse(z.object({ action: z.enum(['aprobar', 'rechazar', 'consultar']), quoteId: z.coerce.number().int().optional(), comment: z.string().trim().max(2000).optional().nullable() }), body),
    );
  }

  // ----- Comisiones -----
  @Get('commissions')
  async listCommissions(@Query() q: Record<string, string>) {
    const { page, rows } = parse(pageQuery, q);
    const cond: SQL[] = [];
    const status = queryEnum(q, 'status', commissions.status.enumValues);
    const userId = queryUuid(q, 'userId');
    const agentId = queryInt(q, 'agentId');
    if (status) cond.push(eq(commissions.status, status));
    if (userId) cond.push(eq(commissions.userId, userId));
    if (agentId) cond.push(eq(commissions.agentId, agentId));
    const where = cond.length ? and(...cond) : undefined;
    const [items, [{ total }], totals] = await Promise.all([
      this.db
        .select({ c: commissions, seller: { id: users.id, name: users.name }, agent: { id: commissionAgents.id, name: commissionAgents.name }, client: { id: clients.id, name: clients.name } })
        .from(commissions)
        .innerJoin(orders, eq(orders.id, commissions.orderId))
        .innerJoin(clients, eq(clients.id, orders.clientId))
        .leftJoin(users, eq(users.id, commissions.userId))
        .leftJoin(commissionAgents, eq(commissionAgents.id, commissions.agentId))
        .where(where)
        .orderBy(desc(commissions.id))
        .limit(rows)
        .offset(page * rows),
      this.db.select({ total: count() }).from(commissions).where(where),
      this.db.select({ currency: commissions.currency, status: commissions.status, amount: sum(commissions.amount) }).from(commissions).where(where).groupBy(commissions.currency, commissions.status),
    ]);
    return {
      items: items.map((r) => ({ ...r.c, seller: r.seller?.id ? r.seller : null, agent: r.agent?.id ? r.agent : null, client: r.client })),
      total,
      totals,
    };
  }

  @Post('commissions/settle')
  async settle(@Body() body: unknown) {
    const { ids } = parse(z.object({ ids: z.array(z.number().int()).min(1) }), body);
    const done = await this.db
      .update(commissions)
      .set({ status: 'liquidada', settledAt: new Date() })
      .where(and(inArray(commissions.id, ids), eq(commissions.status, 'pendiente')))
      .returning({ id: commissions.id });
    if (!done.length) throw new ConflictException('No hay comisiones pendientes entre las elegidas');
    return { settled: done.length };
  }

  // ----- Estadísticas -----
  @Get('stats/commercial')
  async stats(@Query() q: unknown) {
    const f = parse(z.object({ from: isoDate.optional(), to: isoDate.optional() }), q);
    if (f.from && f.to && f.from > f.to) throw new BadRequestException('Rango de fechas inválido');
    const cond: SQL[] = [];
    if (f.from) cond.push(gte(opportunities.createdAt, new Date(f.from)));
    if (f.to) cond.push(lt(opportunities.createdAt, new Date(new Date(f.to).getTime() + 86_400_000)));
    const where = cond.length ? and(...cond) : undefined;

    // Monto representativo de cada presupuesto: el aprobado o, si no hay, la cotización con precio de menor cantidad.
    const priceExpr = sql<string>`coalesce(
      (select amount from ${quotes} q where q.opportunity_id = "opportunities"."id" and q.status = 'aprobado' limit 1),
      (select amount from ${quotes} q where q.opportunity_id = "opportunities"."id" and q.amount is not null order by q.quantity limit 1))`;
    const currencyExpr = sql<string>`coalesce(
      (select currency::text from ${quotes} q where q.opportunity_id = "opportunities"."id" and q.status = 'aprobado' limit 1),
      (select currency::text from ${quotes} q where q.opportunity_id = "opportunities"."id" and q.amount is not null order by q.quantity limit 1), 'ARS')`;

    const base = this.db
      .select({ id: opportunities.id, status: opportunities.status, responsibleId: opportunities.responsibleId, createdAt: opportunities.createdAt, amount: priceExpr.as('amount'), currency: currencyExpr.as('currency') })
      .from(opportunities)
      .where(where)
      .as('b');

    const [byStatus, bySeller, byMonth] = await Promise.all([
      this.db.select({ status: base.status, currency: base.currency, n: count(), amount: sum(base.amount) }).from(base).groupBy(base.status, base.currency),
      this.db
        .select({
          sellerId: base.responsibleId,
          seller: users.name,
          n: count(),
          approved: sql<number>`count(*) filter (where ${base.status} = 'aprobada')`.mapWith(Number),
          approvedAmount: sql<string>`coalesce(sum(${base.amount}) filter (where ${base.status} = 'aprobada' and ${base.currency} = 'ARS'), 0)`,
        })
        .from(base)
        .leftJoin(users, eq(users.id, base.responsibleId))
        .groupBy(base.responsibleId, users.name),
      this.db
        .select({
          month: sql<string>`to_char(${base.createdAt}, 'YYYY-MM')`,
          n: count(),
          approved: sql<number>`count(*) filter (where ${base.status} = 'aprobada')`.mapWith(Number),
        })
        .from(base)
        .groupBy(sql`1`)
        .orderBy(sql`1`),
    ]);
    const total = byStatus.reduce((a, r) => a + r.n, 0);
    const approved = byStatus.filter((r) => r.status === 'aprobada').reduce((a, r) => a + r.n, 0);
    const closed = byStatus.filter((r) => ['aprobada', 'denegada', 'cancelada'].includes(r.status)).reduce((a, r) => a + r.n, 0);
    return { total, approved, conversion: closed ? approved / closed : null, byStatus, bySeller, byMonth };
  }
}
