import { BadRequestException, Body, ConflictException, Controller, Get, Inject, Module, NotFoundException, Param, Post, Put, Query } from '@nestjs/common';
import { and, count, desc, eq, ilike, or, SQL } from 'drizzle-orm';
import { z } from 'zod';
import { ApiZodBody } from '../common/swagger';
import { Auth } from '../common/auth.decorator';
import type { AuthInfo } from '../common/auth.guard';
import { Notifier } from '../common/notify';
import { idParam, optInt, optText, optUuid, pageQuery, parse, reqText } from '../common/validation';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { clients, incidents, suppliers, supplierClaims, users } from '../db/schema';
import { queryEnum, queryInt } from '../common/query';

/** Flujo de incidentes (tipo 8D simplificado). */
const INCIDENT_FLOW: Record<string, string[]> = {
  pendiente: ['analisis', 'no_procedente'],
  analisis: ['ejecucion', 'no_procedente'],
  ejecucion: ['verificacion'],
  verificacion: ['cerrado', 'ejecucion'],
  cerrado: [],
  no_procedente: [],
};

const CLAIM_FLOW: Record<string, string[]> = {
  pendiente: ['revisado'],
  revisado: ['enviado'],
  enviado: ['respondido'],
  respondido: ['verificando', 'cerrado'],
  verificando: ['cerrado', 'enviado'],
  cerrado: [],
};

const incidentBody = z.object({
  title: reqText,
  description: optText,
  origin: z.enum(['interno', 'cliente', 'proveedor']).default('interno'),
  severity: z.enum(['observacion', 'menor', 'mayor', 'critica']).default('menor'),
  orderId: optInt,
  clientId: optInt,
  supplierId: optInt,
  responsibleId: optUuid,
  rootCause: optText,
  correctiveAction: optText,
  verification: optText,
  cost: z.union([z.null(), z.literal(''), z.coerce.number().min(0)]).optional().transform((v) => (typeof v === 'number' ? v.toFixed(2) : null)),
});

const claimBody = z.object({
  supplierId: z.coerce.number().int().positive(),
  incidentId: optInt,
  subject: reqText,
  description: optText,
  response: optText,
  supplierActions: optText,
});

@Controller()
export class CalidadController {
  constructor(@Inject(DB) private readonly db: Db, private readonly notifier: Notifier) {}

  @Get('incidents')
  async listIncidents(@Query() q: Record<string, string>) {
    const { page, rows } = parse(pageQuery, q);
    const cond: SQL[] = [];
    const status = queryEnum(q, 'status', incidents.status.enumValues);
    if (status) cond.push(eq(incidents.status, status));
    if (q.origin) cond.push(eq(incidents.origin, q.origin));
    if (q.search) cond.push(or(ilike(incidents.title, `%${q.search}%`), ilike(incidents.description, `%${q.search}%`))!);
    const where = cond.length ? and(...cond) : undefined;
    const [list, [{ total }], byStatus] = await Promise.all([
      this.db
        .select({ i: incidents, responsible: { id: users.id, name: users.name }, client: { id: clients.id, name: clients.name }, supplier: { id: suppliers.id, name: suppliers.name } })
        .from(incidents)
        .leftJoin(users, eq(users.id, incidents.responsibleId))
        .leftJoin(clients, eq(clients.id, incidents.clientId))
        .leftJoin(suppliers, eq(suppliers.id, incidents.supplierId))
        .where(where)
        .orderBy(desc(incidents.id))
        .limit(rows)
        .offset(page * rows),
      this.db.select({ total: count() }).from(incidents).where(where),
      this.db.select({ status: incidents.status, n: count() }).from(incidents).groupBy(incidents.status),
    ]);
    return {
      items: list.map((r) => ({ ...r.i, responsible: r.responsible?.id ? r.responsible : null, client: r.client?.id ? r.client : null, supplier: r.supplier?.id ? r.supplier : null })),
      total,
      byStatus: Object.fromEntries(byStatus.map((b) => [b.status, b.n])),
      flow: INCIDENT_FLOW,
    };
  }

  @Get('incidents/:id')
  async getIncident(@Param('id') id: string) {
    const [i] = await this.db.select().from(incidents).where(eq(incidents.id, parse(idParam, id)));
    if (!i) throw new NotFoundException('Incidente inexistente');
    return { ...i, next: INCIDENT_FLOW[i.status] };
  }

  @Post('incidents')
  @ApiZodBody(incidentBody)
  async createIncident(@Body() body: unknown, @Auth() a: AuthInfo) {
    const [i] = await this.db.insert(incidents).values({ ...parse(incidentBody, body), createdById: a.sub }).returning();
    await this.notifier.notify(i.responsibleId, `Incidente asignado: ${i.title}`, undefined, `/calidad/incidentes/${i.id}`);
    return i;
  }

  @Put('incidents/:id')
  @ApiZodBody(incidentBody)
  async updateIncident(@Param('id') id: string, @Body() body: unknown) {
    const d = parse(incidentBody, body);
    const [prev] = await this.db.select().from(incidents).where(eq(incidents.id, parse(idParam, id)));
    if (!prev) throw new NotFoundException('Incidente inexistente');
    if (prev.status === 'cerrado' || prev.status === 'no_procedente') throw new ConflictException('El incidente está cerrado');
    const [i] = await this.db.update(incidents).set(d).where(eq(incidents.id, prev.id)).returning();
    if (i.responsibleId && i.responsibleId !== prev.responsibleId) await this.notifier.notify(i.responsibleId, `Incidente asignado: ${i.title}`, undefined, `/calidad/incidentes/${i.id}`);
    return i;
  }

  @Post('incidents/:id/status')
  async incidentStatus(@Param('id') id: string, @Body() body: unknown) {
    const { status } = parse(z.object({ status: z.enum(['pendiente', 'analisis', 'ejecucion', 'verificacion', 'cerrado', 'no_procedente']) }), body);
    const [i] = await this.db.select().from(incidents).where(eq(incidents.id, parse(idParam, id)));
    if (!i) throw new NotFoundException('Incidente inexistente');
    if (!INCIDENT_FLOW[i.status].includes(status)) throw new ConflictException(`No se puede pasar de ${i.status} a ${status}`);
    if (status === 'ejecucion' && !i.rootCause) throw new BadRequestException('Cargá la causa raíz antes de pasar a ejecución');
    if (status === 'verificacion' && !i.correctiveAction) throw new BadRequestException('Cargá la acción correctiva antes de verificar');
    if (status === 'cerrado' && !i.verification) throw new BadRequestException('Cargá el resultado de la verificación antes de cerrar');
    const closed = status === 'cerrado' || status === 'no_procedente';
    const [u] = await this.db.update(incidents).set({ status, closedAt: closed ? new Date() : null }).where(eq(incidents.id, i.id)).returning();
    return u;
  }

  @Get('supplier-claims')
  async listClaims(@Query() q: Record<string, string>) {
    const { page, rows } = parse(pageQuery, q);
    const cond: SQL[] = [];
    const status = queryEnum(q, 'status', supplierClaims.status.enumValues);
    if (status) cond.push(eq(supplierClaims.status, status));
    const supplierId = queryInt(q, 'supplierId');
    if (supplierId) cond.push(eq(supplierClaims.supplierId, supplierId));
    const where = cond.length ? and(...cond) : undefined;
    const [list, [{ total }]] = await Promise.all([
      this.db
        .select({ c: supplierClaims, supplier: { id: suppliers.id, name: suppliers.name } })
        .from(supplierClaims)
        .innerJoin(suppliers, eq(suppliers.id, supplierClaims.supplierId))
        .where(where)
        .orderBy(desc(supplierClaims.id))
        .limit(rows)
        .offset(page * rows),
      this.db.select({ total: count() }).from(supplierClaims).where(where),
    ]);
    return { items: list.map((r) => ({ ...r.c, supplier: r.supplier, next: CLAIM_FLOW[r.c.status] })), total };
  }

  @Post('supplier-claims')
  @ApiZodBody(claimBody)
  async createClaim(@Body() body: unknown, @Auth() a: AuthInfo) {
    const [c] = await this.db.insert(supplierClaims).values({ ...parse(claimBody, body), createdById: a.sub }).returning();
    return c;
  }

  @Put('supplier-claims/:id')
  @ApiZodBody(claimBody)
  async updateClaim(@Param('id') id: string, @Body() body: unknown) {
    const [c] = await this.db.update(supplierClaims).set(parse(claimBody, body)).where(eq(supplierClaims.id, parse(idParam, id))).returning();
    if (!c) throw new NotFoundException('Reclamo inexistente');
    return c;
  }

  @Post('supplier-claims/:id/status')
  async claimStatus(@Param('id') id: string, @Body() body: unknown) {
    const { status } = parse(z.object({ status: z.enum(['pendiente', 'revisado', 'enviado', 'respondido', 'verificando', 'cerrado']) }), body);
    const [c] = await this.db.select().from(supplierClaims).where(eq(supplierClaims.id, parse(idParam, id)));
    if (!c) throw new NotFoundException('Reclamo inexistente');
    if (!CLAIM_FLOW[c.status].includes(status)) throw new ConflictException(`No se puede pasar de ${c.status} a ${status}`);
    if (status === 'respondido' && !c.response) throw new BadRequestException('Cargá la respuesta del proveedor');
    const [u] = await this.db.update(supplierClaims).set({ status, closedAt: status === 'cerrado' ? new Date() : null }).where(eq(supplierClaims.id, c.id)).returning();
    return u;
  }
}

@Module({ controllers: [CalidadController] })
export class CalidadModule {}
