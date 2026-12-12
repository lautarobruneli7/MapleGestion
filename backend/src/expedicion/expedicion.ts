import { BadRequestException, Body, ConflictException, Controller, Get, Inject, Module, NotFoundException, Param, Post, Put, Query } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, isNull, ne, SQL, sql } from 'drizzle-orm';
import { z } from 'zod';
import { Auth } from '../common/auth.decorator';
import type { AuthInfo } from '../common/auth.guard';
import { Notifier } from '../common/notify';
import { idParam, optDate, optText, pageQuery, parse } from '../common/validation';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { clients, invoiceLines, invoices, opportunities, orders, products, settings, shipments } from '../db/schema';
import { DEFAULT_SETTINGS } from '../sistema/sistema.controller';
import { ArcaClient, IVA_IDS } from './arca';

const FLOW = ['sin_confirmar', 'pendiente', 'coordinada', 'facturada', 'en_transito', 'entregada'] as const;
type ShipmentStatus = (typeof FLOW)[number];

/** Tipo de documento ARCA según lo cargado en el cliente. */
const docTypeFor = (docType: string | null, docNumber: string | null) => {
  const t = (docType ?? '').toUpperCase();
  if (!docNumber) return { docType: 99, docNumber: '0' };
  if (t.includes('CUIT') || t.includes('CUIL')) return { docType: 80, docNumber };
  if (t.includes('DNI')) return { docType: 96, docNumber };
  return { docType: 99, docNumber: '0' };
};

@Controller()
export class ExpedicionController {
  constructor(@Inject(DB) private readonly db: Db, private readonly arca: ArcaClient, private readonly notifier: Notifier) {}

  // ----- Entregas -----
  @Get('shipments')
  async list(@Query() q: Record<string, string>) {
    const { page, rows } = parse(pageQuery.extend({ rows: z.coerce.number().int().min(1).max(500).default(50) }), q);
    const cond: SQL[] = [];
    if (q.status) cond.push(eq(shipments.status, q.status as ShipmentStatus));
    if (q.date) cond.push(eq(shipments.scheduledDate, q.date));
    if (q.orderId) cond.push(eq(shipments.orderId, Number(q.orderId)));
    if (q.open === 'true') cond.push(ne(shipments.status, 'entregada'));
    const where = cond.length ? and(...cond) : undefined;
    const [list, [{ total }]] = await Promise.all([
      this.db
        .select({ s: shipments, order: { id: orders.id, quantity: orders.quantity, status: orders.status }, client: { id: clients.id, name: clients.name, address: clients.address }, product: { id: products.id, name: products.name } })
        .from(shipments)
        .innerJoin(orders, eq(orders.id, shipments.orderId))
        .innerJoin(clients, eq(clients.id, orders.clientId))
        .innerJoin(products, eq(products.id, orders.productId))
        .where(where)
        .orderBy(q.date ? asc(shipments.routeOrder) : desc(shipments.id))
        .limit(rows)
        .offset(page * rows),
      this.db.select({ total: count() }).from(shipments).where(where),
    ]);
    return { items: list.map((r) => ({ ...r.s, order: r.order, client: r.client, product: r.product })), total };
  }

  /** Órdenes terminadas (o en producción) con unidades pendientes de entregar. */
  @Get('shipments/pending-orders')
  async pendingOrders() {
    const shipped = sql<number>`coalesce((select sum(quantity) from ${shipments} s where s.order_id = ${orders.id}), 0)`.mapWith(Number);
    const rows = await this.db
      .select({ id: orders.id, quantity: orders.quantity, status: orders.status, deliveryDate: orders.deliveryDate, shipped, client: clients.name, address: clients.address, product: products.name })
      .from(orders)
      .innerJoin(clients, eq(clients.id, orders.clientId))
      .innerJoin(products, eq(products.id, orders.productId))
      .where(inArray(orders.status, ['en_produccion', 'terminado']))
      .orderBy(asc(orders.deliveryDate));
    return rows.filter((r) => r.shipped < r.quantity);
  }

  @Post('shipments')
  async create(@Body() body: unknown, @Auth() a: AuthInfo) {
    const d = parse(
      z.object({ orderId: z.coerce.number().int().positive(), quantity: z.coerce.number().int().positive(), scheduledDate: optDate, address: optText, carrier: optText, notes: optText }),
      body,
    );
    return this.db.transaction(async (tx) => {
      const [o] = await tx.select().from(orders).where(eq(orders.id, d.orderId)).for('update');
      if (!o) throw new BadRequestException('Orden inexistente');
      if (o.status === 'anulado' || o.status === 'entregado') throw new ConflictException(`La orden está ${o.status}`);
      const [{ shipped }] = await tx.select({ shipped: sql<number>`coalesce(sum(${shipments.quantity}), 0)`.mapWith(Number) }).from(shipments).where(eq(shipments.orderId, o.id));
      if (shipped + d.quantity > o.quantity) throw new ConflictException(`Quedan ${o.quantity - shipped} unidades por entregar`);
      let address = d.address;
      if (!address) [{ address }] = await tx.select({ address: clients.address }).from(clients).where(eq(clients.id, o.clientId));
      const [s] = await tx.insert(shipments).values({ ...d, address, status: d.scheduledDate ? 'coordinada' : 'sin_confirmar', createdById: a.sub }).returning();
      return s;
    });
  }

  @Put('shipments/:id')
  async update(@Param('id') id: string, @Body() body: unknown) {
    const d = parse(
      z.object({
        scheduledDate: optDate, address: optText, carrier: optText, notes: optText,
        packages: z.array(z.object({ units: z.coerce.number().int().positive(), weightKg: z.union([z.null(), z.literal(''), z.coerce.number().positive()]).optional().transform((v) => (typeof v === 'number' ? v : null)) })).max(200).default([]),
      }),
      body,
    );
    const [s] = await this.db.update(shipments).set(d).where(eq(shipments.id, parse(idParam, id))).returning();
    if (!s) throw new NotFoundException('Entrega inexistente');
    return s;
  }

  /** Avanza el estado. "entregada" registra quién recibió y, si se completó la orden terminada, la marca entregada. */
  @Post('shipments/:id/status')
  async setStatus(@Param('id') id: string, @Body() body: unknown) {
    const d = parse(z.object({ status: z.enum(FLOW), receivedBy: optText }), body);
    return this.db.transaction(async (tx) => {
      const [s] = await tx.select().from(shipments).where(eq(shipments.id, parse(idParam, id))).for('update');
      if (!s) throw new NotFoundException('Entrega inexistente');
      if (s.status === 'entregada') throw new ConflictException('La entrega ya está cerrada');
      if (FLOW.indexOf(d.status) < FLOW.indexOf(s.status)) throw new ConflictException('No se puede volver a un estado anterior');
      if (d.status === 'facturada' && !s.invoiceId) throw new ConflictException('Generá la factura desde la sección Facturación');
      if (d.status === 'entregada' && !d.receivedBy) throw new BadRequestException('Indicá quién recibió');
      const delivered = d.status === 'entregada';
      const [u] = await tx
        .update(shipments)
        .set({ status: d.status, receivedBy: delivered ? d.receivedBy : s.receivedBy, deliveredAt: delivered ? new Date() : null })
        .where(eq(shipments.id, s.id))
        .returning();
      if (delivered) {
        const [o] = await tx.select().from(orders).where(eq(orders.id, s.orderId));
        const [{ done }] = await tx
          .select({ done: sql<number>`coalesce(sum(${shipments.quantity}), 0)`.mapWith(Number) })
          .from(shipments)
          .where(and(eq(shipments.orderId, s.orderId), eq(shipments.status, 'entregada')));
        if (o.status === 'terminado' && done >= o.quantity) {
          await tx.update(orders).set({ status: 'entregado', updatedAt: new Date() }).where(eq(orders.id, o.id));
          const [opp] = await tx.select({ responsibleId: opportunities.responsibleId }).from(opportunities).where(eq(opportunities.id, o.opportunityId));
          await this.notifier.notify(opp?.responsibleId, `Orden Nº ${o.id} entregada`, `Recibió: ${d.receivedBy}`, '/ordenes');
        }
      }
      return u;
    });
  }

  @Post('shipments/route')
  async route(@Body() body: unknown) {
    const { date, ids } = parse(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), ids: z.array(z.number().int()).min(1) }), body);
    await this.db.transaction(async (tx) => {
      for (const [i, sid] of ids.entries()) await tx.update(shipments).set({ routeOrder: i + 1, scheduledDate: date }).where(eq(shipments.id, sid));
    });
    return { ok: true };
  }

  // ----- Facturación -----
  @Get('invoices/arca-status')
  arcaStatus() {
    return this.arca.status();
  }

  @Get('invoices')
  async invoicesList(@Query() q: Record<string, string>) {
    const { page, rows } = parse(pageQuery, q);
    const cond: SQL[] = [];
    if (q.status) cond.push(eq(invoices.status, q.status as 'borrador'));
    if (q.clientId) cond.push(eq(invoices.clientId, Number(q.clientId)));
    const where = cond.length ? and(...cond) : undefined;
    const [list, [{ total }]] = await Promise.all([
      this.db
        .select({ i: invoices, client: { id: clients.id, name: clients.name } })
        .from(invoices)
        .innerJoin(clients, eq(clients.id, invoices.clientId))
        .where(where)
        .orderBy(desc(invoices.id))
        .limit(rows)
        .offset(page * rows),
      this.db.select({ total: count() }).from(invoices).where(where),
    ]);
    return { items: list.map((r) => ({ ...r.i, client: r.client })), total };
  }

  @Get('invoices/:id')
  async invoice(@Param('id') id: string) {
    const iid = parse(idParam, id);
    const [r] = await this.db
      .select({ i: invoices, client: clients })
      .from(invoices)
      .innerJoin(clients, eq(clients.id, invoices.clientId))
      .where(eq(invoices.id, iid));
    if (!r) throw new NotFoundException('Factura inexistente');
    const lines = await this.db.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, iid)).orderBy(asc(invoiceLines.id));
    const [company] = await this.db.select().from(settings).where(eq(settings.key, 'companyName'));
    return { ...r.i, client: r.client, lines, company: company?.value ?? DEFAULT_SETTINGS.companyName, arca: this.arca.status() };
  }

  /**
   * Arma una factura en borrador con las órdenes elegidas (todas del mismo cliente y moneda)
   * y vincula las entregas no facturadas de esas órdenes.
   */
  @Post('invoices')
  async createInvoice(@Body() body: unknown, @Auth() a: AuthInfo) {
    const d = parse(z.object({ orderIds: z.array(z.number().int()).min(1).max(50), issueDate: optDate }), body);
    return this.db.transaction(async (tx) => {
      const os = await tx
        .select({ o: orders, product: products.name, client: clients })
        .from(orders)
        .innerJoin(products, eq(products.id, orders.productId))
        .innerJoin(clients, eq(clients.id, orders.clientId))
        .where(inArray(orders.id, d.orderIds));
      if (os.length !== d.orderIds.length) throw new BadRequestException('Alguna orden no existe');
      if (new Set(os.map((x) => x.o.clientId)).size > 1) throw new BadRequestException('Las órdenes tienen que ser del mismo cliente');
      if (new Set(os.map((x) => x.o.currency)).size > 1) throw new BadRequestException('Las órdenes tienen que estar en la misma moneda');
      if (os.some((x) => x.o.status === 'anulado')) throw new ConflictException('Hay órdenes anuladas');
      const already = await tx
        .select({ orderId: invoiceLines.orderId })
        .from(invoiceLines)
        .innerJoin(invoices, eq(invoices.id, invoiceLines.invoiceId))
        .where(and(inArray(invoiceLines.orderId, d.orderIds), ne(invoices.status, 'anulada'), ne(invoices.status, 'rechazada')));
      if (already.length) throw new ConflictException(`La orden ${already[0].orderId} ya tiene factura`);

      const client = os[0].client;
      const sets = Object.fromEntries((await tx.select().from(settings)).map((s) => [s.key, s.value]));
      const companyIva = (sets.companyIvaCondition ?? 'RI') as string;
      // RI a RI: A; RI a otros: B; monotributista: C (sin IVA discriminado)
      const voucherType = companyIva === 'MONO' ? 11 : client.ivaCondition === 1 ? 1 : 6;
      const lines = os.map(({ o, product }) => {
        const net = Number(o.amount);
        return { orderId: o.id, description: `${product} - Orden Nº ${o.id}`, quantity: String(o.quantity), unitPrice: (net / o.quantity).toFixed(4), vatRate: o.vatExempt || voucherType === 11 ? '0' : o.vatRate, net: net.toFixed(2) };
      });
      const net = lines.reduce((s, l) => s + Number(l.net), 0);
      const vat = lines.reduce((s, l) => s + (Number(l.net) * Number(l.vatRate)) / 100, 0);
      const doc = docTypeFor(client.docType, client.docNumber);
      const currency = os[0].o.currency;
      const [inv] = await tx
        .insert(invoices)
        .values({
          clientId: client.id,
          letter: voucherType === 1 ? 'A' : voucherType === 11 ? 'C' : 'B',
          voucherType,
          pointOfSale: Number(sets.invoicePointOfSale ?? DEFAULT_SETTINGS.invoicePointOfSale),
          issueDate: d.issueDate ?? new Date().toISOString().slice(0, 10),
          currency,
          usdRate: currency === 'USD' ? String(sets.usdRate ?? DEFAULT_SETTINGS.usdRate) : '1',
          net: net.toFixed(2),
          vat: vat.toFixed(2),
          total: (net + vat).toFixed(2),
          ...doc,
          ivaCondition: client.ivaCondition,
          createdById: a.sub,
        })
        .returning();
      await tx.insert(invoiceLines).values(lines.map((l) => ({ ...l, invoiceId: inv.id })));
      await tx.update(shipments).set({ invoiceId: inv.id }).where(and(inArray(shipments.orderId, d.orderIds), isNull(shipments.invoiceId)));
      return inv;
    });
  }

  /** Pide el CAE a ARCA. Si ARCA rechaza, la factura queda "rechazada" con los mensajes. */
  @Post('invoices/:id/authorize')
  async authorize(@Param('id') id: string) {
    const iid = parse(idParam, id);
    const [inv] = await this.db.select().from(invoices).where(eq(invoices.id, iid));
    if (!inv) throw new NotFoundException('Factura inexistente');
    if (inv.status !== 'borrador' && inv.status !== 'rechazada') throw new ConflictException(`La factura está ${inv.status}`);
    const lines = await this.db.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, iid));
    const byRate = new Map<string, { base: number; amount: number }>();
    let exempt = 0;
    for (const l of lines) {
      const rate = String(Number(l.vatRate));
      if (inv.voucherType !== 11 && rate === '0') { exempt += Number(l.net); continue; }
      const cur = byRate.get(rate) ?? { base: 0, amount: 0 };
      cur.base += Number(l.net);
      cur.amount += (Number(l.net) * Number(rate)) / 100;
      byRate.set(rate, cur);
    }
    const vat = inv.voucherType === 11 ? [] : [...byRate.entries()].map(([rate, v]) => {
      if (!IVA_IDS[rate]) throw new BadRequestException(`Alícuota de IVA no soportada por ARCA: ${rate}%`);
      return { id: IVA_IDS[rate], base: Math.round(v.base * 100) / 100, amount: Math.round(v.amount * 100) / 100 };
    });
    const net = inv.voucherType === 11 ? Number(inv.total) : vat.reduce((s, a) => s + a.base, 0);
    const total = Math.round((net + exempt + vat.reduce((s, a) => s + a.amount, 0)) * 100) / 100;

    const res = await this.arca.authorize({
      pointOfSale: inv.pointOfSale,
      voucherType: inv.voucherType,
      concept: 1,
      docType: inv.docType,
      docNumber: inv.docNumber,
      issueDate: inv.issueDate,
      ivaCondition: inv.ivaCondition,
      currency: inv.currency === 'USD' ? 'DOL' : 'PES',
      rate: Number(inv.usdRate),
      net,
      exempt,
      vat,
      total,
    });
    const ok = res.result === 'A' || res.result === 'P';
    const [u] = await this.db
      .update(invoices)
      .set({ status: ok ? 'autorizada' : 'rechazada', number: ok ? res.number : inv.number, cae: res.cae, caeDueDate: res.caeDue, arcaResult: res.result, arcaMessages: res.messages.join('\n') || null })
      .where(eq(invoices.id, iid))
      .returning();
    if (ok) await this.db.update(shipments).set({ status: 'facturada' }).where(and(eq(shipments.invoiceId, iid), inArray(shipments.status, ['sin_confirmar', 'pendiente', 'coordinada'])));
    return u;
  }

  /** Solo se anulan borradores o rechazadas; una autorizada se anula con nota de crédito (etapa siguiente). */
  @Post('invoices/:id/cancel')
  async cancel(@Param('id') id: string) {
    const iid = parse(idParam, id);
    const [inv] = await this.db.select().from(invoices).where(eq(invoices.id, iid));
    if (!inv) throw new NotFoundException('Factura inexistente');
    if (inv.status === 'autorizada') throw new ConflictException('Una factura autorizada se anula con nota de crédito');
    await this.db.update(shipments).set({ invoiceId: null }).where(eq(shipments.invoiceId, iid));
    const [u] = await this.db.update(invoices).set({ status: 'anulada' }).where(eq(invoices.id, iid)).returning();
    return u;
  }
}

@Module({ controllers: [ExpedicionController], providers: [ArcaClient] })
export class ExpedicionModule {}
