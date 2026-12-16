import { BadRequestException, Body, ConflictException, Controller, Get, Inject, Module, NotFoundException, Param, Post, Put, Query } from '@nestjs/common';
import { and, asc, count, desc, eq, gte, inArray, isNull, lt, ne, notInArray, or, SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { ApiZodBody } from '../common/swagger';
import { Auth } from '../common/auth.decorator';
import type { AuthInfo } from '../common/auth.guard';
import { crudController } from '../common/crud';
import { queryDate, queryEnum, queryInt, queryUuid } from '../common/query';
import { Notifier } from '../common/notify';
import { active, idParam, moneyStr, optDate, optInt, optText, optUuid, pageQuery, parse, reqText } from '../common/validation';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import {
  clients, jobProfiles, machines, opportunities, orders, products, routineTasks, sectors, suppliers, tickets, userJobProfiles, users, workSessions,
} from '../db/schema';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export const JobProfilesController = crudController({
  path: 'job-profiles', table: jobProfiles, search: ['name'],
  schema: z.object({ name: reqText, type: z.enum(['operativo', 'supervisor']).default('operativo'), reportsToId: optInt, sectorId: optInt, costPerHour: moneyStr, active }),
});

export const RoutineTasksController = crudController({
  path: 'routine-tasks', table: routineTasks, search: ['name'], filters: ['jobProfileId', 'status'],
  schema: z.object({
    name: reqText, description: optText, jobProfileId: z.coerce.number().int().positive(),
    periodicity: z.enum(['ninguna', 'diaria', 'semanal', 'mensual']).default('ninguna'),
    status: z.enum(['habilitada', 'deshabilitada', 'finalizada']).default('habilitada'),
  }),
});

const ticketBody = z.object({
  orderId: z.coerce.number().int().positive(),
  sectorId: z.coerce.number().int().positive(),
  machineId: optInt,
  assignedUserId: optUuid,
  process: reqText,
  description: optText,
  sequence: z.coerce.number().int().min(1).default(1),
  estimatedMinutes: optInt,
  plannedDate: optDate,
  outsourced: z.boolean().default(false),
  supplierId: optInt,
});

const OPEN_TICKET = ['en_cola', 'pendiente', 'activo', 'pausado'] as const;
/**
 * Órdenes cerradas: sus tickets ya no se trabajan ni se planifican aunque sigan "en cola".
 * Maple no anula los tickets al anular la orden, así que los datos importados traen miles así.
 */
const CLOSED_ORDER = ['anulado', 'entregado'] as const;

@Controller()
export class ProduccionController {
  constructor(@Inject(DB) private readonly db: Db, private readonly notifier: Notifier) {}

  private ticketQuery() {
    const assigned = alias(users, 'assigned');
    return this.db
      .select({
        t: tickets,
        order: { id: orders.id, status: orders.status, quantity: orders.quantity, deliveryDate: orders.deliveryDate, priority: orders.priority },
        client: { id: clients.id, name: clients.name },
        product: { id: products.id, name: products.name },
        sector: { id: sectors.id, name: sectors.name },
        machine: { id: machines.id, name: machines.name },
        assigned: { id: assigned.id, name: assigned.name },
        supplier: { id: suppliers.id, name: suppliers.name },
      })
      .from(tickets)
      .innerJoin(orders, eq(orders.id, tickets.orderId))
      .innerJoin(clients, eq(clients.id, orders.clientId))
      .innerJoin(products, eq(products.id, orders.productId))
      .innerJoin(sectors, eq(sectors.id, tickets.sectorId))
      .leftJoin(machines, eq(machines.id, tickets.machineId))
      .leftJoin(assigned, eq(assigned.id, tickets.assignedUserId))
      .leftJoin(suppliers, eq(suppliers.id, tickets.supplierId))
      .$dynamic();
  }

  private flat(rows: Awaited<ReturnType<ProduccionController['ticketQuery']>>) {
    return rows.map((r) => ({
      ...r.t, order: r.order, client: r.client, product: r.product, sector: r.sector,
      machine: r.machine?.id ? r.machine : null, assigned: r.assigned?.id ? r.assigned : null, supplier: r.supplier?.id ? r.supplier : null,
    }));
  }

  // ----- Tickets -----
  @Get('tickets')
  async listTickets(@Query() q: Record<string, string>) {
    const { page, rows } = parse(pageQuery.extend({ rows: z.coerce.number().int().min(1).max(500).default(100) }), q);
    const cond: SQL[] = [];
    const orderId = queryInt(q, 'orderId');
    const sectorId = queryInt(q, 'sectorId');
    const machineId = queryInt(q, 'machineId');
    const status = queryEnum(q, 'status', tickets.status.enumValues);
    if (orderId) cond.push(eq(tickets.orderId, orderId));
    if (sectorId) cond.push(eq(tickets.sectorId, sectorId));
    if (machineId) cond.push(eq(tickets.machineId, machineId));
    if (status) cond.push(eq(tickets.status, status));
    if (q.open === 'true') cond.push(inArray(tickets.status, [...OPEN_TICKET]));
    if (q.outsourced) cond.push(eq(tickets.outsourced, q.outsourced === 'true'));
    const where = cond.length ? and(...cond) : undefined;
    const [list, [{ total }]] = await Promise.all([
      this.ticketQuery().where(where).orderBy(desc(orders.priority), desc(tickets.priority), asc(tickets.plannedDate), asc(tickets.orderId), asc(tickets.sequence)).limit(rows).offset(page * rows),
      this.db.select({ total: count() }).from(tickets).where(where),
    ]);
    return { items: this.flat(list), total };
  }

  @Post('tickets')
  @ApiZodBody(ticketBody)
  async createTicket(@Body() body: unknown) {
    const d = parse(ticketBody, body);
    const [o] = await this.db.select().from(orders).where(eq(orders.id, d.orderId));
    if (!o) throw new BadRequestException('Orden inexistente');
    if (o.status === 'entregado' || o.status === 'anulado') throw new ConflictException(`La orden está ${o.status}`);
    const [t] = await this.db.insert(tickets).values(d).returning();
    if (t.assignedUserId) await this.notifier.notify(t.assignedUserId, `Nuevo ticket: ${t.process}`, `Orden Nº ${t.orderId}`, '/mi-trabajo');
    return t;
  }

  @Put('tickets/:id')
  @ApiZodBody(ticketBody)
  async updateTicket(@Param('id') id: string, @Body() body: unknown) {
    const d = parse(ticketBody.omit({ orderId: true }).extend({ priority: z.coerce.number().int().default(0) }), body);
    const [prev] = await this.db.select().from(tickets).where(eq(tickets.id, parse(idParam, id)));
    if (!prev) throw new NotFoundException('Ticket inexistente');
    const [t] = await this.db.update(tickets).set(d).where(eq(tickets.id, prev.id)).returning();
    if (t.assignedUserId && t.assignedUserId !== prev.assignedUserId) await this.notifier.notify(t.assignedUserId, `Te asignaron: ${t.process}`, `Orden Nº ${t.orderId}`, '/mi-trabajo');
    return t;
  }

  /** Planificación: mover un ticket a otra máquina/fecha/operario y reordenar la cola. */
  @Post('tickets/reorder')
  async reorder(@Body() body: unknown) {
    const { ids } = parse(z.object({ ids: z.array(z.number().int()).min(1).max(500) }), body);
    await this.db.transaction(async (tx) => {
      for (const [i, tid] of ids.entries()) await tx.update(tickets).set({ priority: ids.length - i }).where(eq(tickets.id, tid));
    });
    return { ok: true };
  }

  @Post('tickets/:id/cancel')
  async cancelTicket(@Param('id') id: string) {
    return this.db.transaction(async (tx) => {
      const t = await this.lockTicket(tx, parse(idParam, id));
      if (t.status === 'terminado') throw new ConflictException('El ticket ya está terminado');
      await this.closeOpenSessions(tx, eq(workSessions.ticketId, t.id));
      const [u] = await tx.update(tickets).set({ status: 'anulado' }).where(eq(tickets.id, t.id)).returning();
      await this.syncOrder(tx, t.orderId);
      return u;
    });
  }

  /** Para tickets tercerizados (sin sesiones): marcar terminado directamente. */
  @Post('tickets/:id/finish')
  async finishTicket(@Param('id') id: string, @Body() body: unknown) {
    const { quantity } = parse(z.object({ quantity: optInt }), body ?? {});
    return this.db.transaction(async (tx) => {
      const t = await this.lockTicket(tx, parse(idParam, id));
      if (!(OPEN_TICKET as readonly string[]).includes(t.status)) throw new ConflictException(`El ticket está ${t.status}`);
      await this.closeOpenSessions(tx, eq(workSessions.ticketId, t.id));
      const [u] = await tx.update(tickets).set({ status: 'terminado', finishedAt: new Date(), quantityDone: quantity ?? t.quantityDone }).where(eq(tickets.id, t.id)).returning();
      await this.syncOrder(tx, t.orderId);
      return u;
    });
  }

  private async lockTicket(tx: Tx, id: number) {
    const [t] = await tx.select().from(tickets).where(eq(tickets.id, id)).for('update');
    if (!t) throw new NotFoundException('Ticket inexistente');
    return t;
  }

  private closeOpenSessions(tx: Tx, cond: SQL) {
    return tx.update(workSessions).set({ endedAt: new Date() }).where(and(cond, isNull(workSessions.endedAt)));
  }

  /**
   * Mantiene el estado de la orden según sus tickets:
   * con algún ticket activo/terminado pasa a "en_produccion"; con todos terminados (y al menos uno), a "terminado".
   */
  private async syncOrder(tx: Tx, orderId: number) {
    const [o] = await tx.select().from(orders).where(eq(orders.id, orderId));
    if (!o || o.status === 'entregado' || o.status === 'anulado') return;
    const ts = await tx.select({ status: tickets.status }).from(tickets).where(and(eq(tickets.orderId, orderId), ne(tickets.status, 'anulado')));
    if (!ts.length) return;
    const allDone = ts.every((t) => t.status === 'terminado');
    const started = ts.some((t) => t.status === 'activo' || t.status === 'pausado' || t.status === 'terminado');
    const next = allDone ? 'terminado' : started ? 'en_produccion' : o.status;
    if (next !== o.status) {
      await tx.update(orders).set({ status: next, updatedAt: new Date() }).where(eq(orders.id, orderId));
      if (next === 'terminado') {
        const [opp] = await tx.select({ responsibleId: opportunities.responsibleId }).from(opportunities).where(eq(opportunities.id, o.opportunityId));
        await this.notifier.notify(opp?.responsibleId, `Orden Nº ${orderId} terminada`, 'Lista para entregar', '/ordenes');
      }
    }
  }

  // ----- Sesiones de trabajo -----
  @Get('sessions/current')
  async current(@Auth() a: AuthInfo) {
    const [s] = await this.db
      .select({ s: workSessions, ticket: { id: tickets.id, process: tickets.process, orderId: tickets.orderId }, task: { id: routineTasks.id, name: routineTasks.name } })
      .from(workSessions)
      .leftJoin(tickets, eq(tickets.id, workSessions.ticketId))
      .leftJoin(routineTasks, eq(routineTasks.id, workSessions.routineTaskId))
      .where(and(eq(workSessions.userId, a.sub), isNull(workSessions.endedAt)));
    return s ? { ...s.s, ticket: s.ticket?.id ? s.ticket : null, task: s.task?.id ? s.task : null } : null;
  }

  /** Empieza a trabajar en un ticket o en una tarea habitual. Cierra la sesión abierta que hubiera. */
  @Post('sessions/start')
  async start(@Body() body: unknown, @Auth() a: AuthInfo) {
    const d = parse(z.object({ ticketId: optInt, routineTaskId: optInt }), body);
    if (!d.ticketId === !d.routineTaskId) throw new BadRequestException('Indicá un ticket o una tarea');
    return this.db.transaction(async (tx) => {
      await this.stopCurrent(tx, a.sub, 'pausado');
      if (d.ticketId) {
        const t = await this.lockTicket(tx, d.ticketId);
        if (!(OPEN_TICKET as readonly string[]).includes(t.status)) throw new ConflictException(`El ticket está ${t.status}`);
        if (t.outsourced) throw new ConflictException('El ticket está tercerizado');
        await tx.update(tickets).set({ status: 'activo', assignedUserId: t.assignedUserId ?? a.sub }).where(eq(tickets.id, t.id));
        await this.syncOrder(tx, t.orderId);
      } else {
        const [rt] = await tx.select().from(routineTasks).where(eq(routineTasks.id, d.routineTaskId!));
        if (!rt || rt.status !== 'habilitada') throw new ConflictException('La tarea no está habilitada');
      }
      const [s] = await tx.insert(workSessions).values({ userId: a.sub, ticketId: d.ticketId, routineTaskId: d.routineTaskId }).returning();
      return s;
    });
  }

  /** Cierra la sesión actual. Con `finish` el ticket queda terminado; si no, pausado. */
  @Post('sessions/stop')
  async stop(@Body() body: unknown, @Auth() a: AuthInfo) {
    const d = parse(z.object({ finish: z.boolean().default(false), quantity: optInt, notes: optText }), body ?? {});
    return this.db.transaction(async (tx) => {
      const s = await this.stopCurrent(tx, a.sub, d.finish ? 'terminado' : 'pausado', d.quantity, d.notes);
      if (!s) throw new ConflictException('No tenés una sesión abierta');
      return s;
    });
  }

  private async stopCurrent(tx: Tx, userId: string, ticketStatus: 'pausado' | 'terminado', quantity?: number | null, notes?: string | null) {
    const [s] = await tx
      .update(workSessions)
      .set({ endedAt: new Date(), quantity: quantity ?? null, notes: notes ?? null })
      .where(and(eq(workSessions.userId, userId), isNull(workSessions.endedAt)))
      .returning();
    if (s?.ticketId) {
      const t = await this.lockTicket(tx, s.ticketId);
      const [{ others }] = await tx
        .select({ others: count() })
        .from(workSessions)
        .where(and(eq(workSessions.ticketId, t.id), isNull(workSessions.endedAt)));
      const status = ticketStatus === 'terminado' ? 'terminado' : others > 0 ? 'activo' : 'pausado';
      await tx
        .update(tickets)
        .set({ status, quantityDone: t.quantityDone + (quantity ?? 0), finishedAt: status === 'terminado' ? new Date() : null })
        .where(eq(tickets.id, t.id));
      await this.syncOrder(tx, t.orderId);
    }
    return s;
  }

  @Get('sessions')
  async sessions(@Query() q: Record<string, string>, @Auth() a: AuthInfo) {
    const { page, rows } = parse(pageQuery, q);
    const cond: SQL[] = [];
    // "mine" = solo las propias; sin eso, las de todos (supervisión)
    if (q.mine === 'true' || a.role === 'consulta') cond.push(eq(workSessions.userId, a.sub));
    else if (queryUuid(q, 'userId')) cond.push(eq(workSessions.userId, q.userId));
    const from = queryDate(q, 'from');
    const to = queryDate(q, 'to');
    if (from) cond.push(gte(workSessions.startedAt, new Date(from)));
    if (to) cond.push(lt(workSessions.startedAt, new Date(new Date(to).getTime() + 86_400_000)));
    if (q.open === 'true') cond.push(isNull(workSessions.endedAt));
    const where = cond.length ? and(...cond) : undefined;
    const minutes = sql<number>`round(extract(epoch from (coalesce(${workSessions.endedAt}, now()) - ${workSessions.startedAt})) / 60)`.mapWith(Number);
    const [list, [{ total, totalMinutes }]] = await Promise.all([
      this.db
        .select({ s: workSessions, minutes, user: { id: users.id, name: users.name }, ticket: { id: tickets.id, process: tickets.process, orderId: tickets.orderId }, task: { id: routineTasks.id, name: routineTasks.name } })
        .from(workSessions)
        .innerJoin(users, eq(users.id, workSessions.userId))
        .leftJoin(tickets, eq(tickets.id, workSessions.ticketId))
        .leftJoin(routineTasks, eq(routineTasks.id, workSessions.routineTaskId))
        .where(where)
        .orderBy(desc(workSessions.startedAt))
        .limit(rows)
        .offset(page * rows),
      this.db.select({ total: count(), totalMinutes: sql<number>`coalesce(sum(${minutes}), 0)`.mapWith(Number) }).from(workSessions).where(where),
    ]);
    return {
      items: list.map((r) => ({ ...r.s, minutes: r.minutes, user: r.user, ticket: r.ticket?.id ? r.ticket : null, task: r.task?.id ? r.task : null })),
      total,
      totalMinutes,
    };
  }

  // ----- Mi trabajo -----
  /** Tickets abiertos asignados al usuario o de los sectores de sus perfiles, más sus tareas habituales. */
  @Get('my-work')
  async myWork(@Auth() a: AuthInfo, @Query('jobProfileId') jobProfileId?: string) {
    const profiles = await this.db
      .select({ id: jobProfiles.id, name: jobProfiles.name, type: jobProfiles.type, sectorId: jobProfiles.sectorId })
      .from(userJobProfiles)
      .innerJoin(jobProfiles, eq(jobProfiles.id, userJobProfiles.jobProfileId))
      .where(eq(userJobProfiles.userId, a.sub))
      .orderBy(asc(jobProfiles.name));
    const active = profiles.filter((p) => !jobProfileId || p.id === Number(jobProfileId));
    const sectorIds = active.map((p) => p.sectorId).filter((s): s is number => !!s);
    const ticketCond = or(eq(tickets.assignedUserId, a.sub), sectorIds.length ? and(inArray(tickets.sectorId, sectorIds), isNull(tickets.assignedUserId)) : undefined);
    const [ts, tasks] = await Promise.all([
      this.ticketQuery()
        .where(and(inArray(tickets.status, [...OPEN_TICKET]), notInArray(orders.status, [...CLOSED_ORDER]), eq(tickets.outsourced, false), ticketCond))
        .orderBy(desc(orders.priority), desc(tickets.priority), asc(tickets.plannedDate), asc(tickets.orderId), asc(tickets.sequence))
        .limit(100),
      active.length
        ? this.db.select().from(routineTasks).where(and(inArray(routineTasks.jobProfileId, active.map((p) => p.id)), eq(routineTasks.status, 'habilitada'))).orderBy(asc(routineTasks.name))
        : Promise.resolve([]),
    ]);
    return { profiles, tickets: this.flat(ts), tasks };
  }

  // ----- Planificación por sector -----
  @Get('planning')
  async planning(@Query() q: Record<string, string>) {
    const sectorId = queryInt(q, 'sectorId');
    const [allSectors, ts, ms, busy] = await Promise.all([
      this.db.select().from(sectors).where(eq(sectors.active, true)).orderBy(asc(sectors.sequence), asc(sectors.name)),
      this.ticketQuery()
        .where(and(inArray(tickets.status, [...OPEN_TICKET]), notInArray(orders.status, [...CLOSED_ORDER]), sectorId ? eq(tickets.sectorId, sectorId) : undefined))
        .orderBy(desc(orders.priority), desc(tickets.priority), asc(tickets.plannedDate), asc(tickets.orderId), asc(tickets.sequence)),
      this.db.select({ id: machines.id, name: machines.name, sectorId: machines.sectorId }).from(machines).where(eq(machines.active, true)).orderBy(asc(machines.name)),
      // Minutos estimados por máquina y día, para detectar sobrecarga
      this.db
        .select({ machineId: tickets.machineId, day: tickets.plannedDate, minutes: sql<number>`coalesce(sum(${tickets.estimatedMinutes}), 0)`.mapWith(Number) })
        .from(tickets)
        .innerJoin(orders, eq(orders.id, tickets.orderId))
        .where(and(
          inArray(tickets.status, [...OPEN_TICKET]), notInArray(orders.status, [...CLOSED_ORDER]),
          sql`${tickets.machineId} is not null`, sql`${tickets.plannedDate} is not null`,
        ))
        .groupBy(tickets.machineId, tickets.plannedDate),
    ]);
    return { sectors: allSectors, machines: ms, tickets: this.flat(ts), load: busy };
  }
}

@Module({ controllers: [JobProfilesController, RoutineTasksController, ProduccionController] })
export class ProduccionModule {}
