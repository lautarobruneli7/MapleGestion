import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Inject, NotFoundException, Param, Post, Put, Query } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { and, asc, count, desc, eq, inArray, isNull, SQL } from 'drizzle-orm';
import { z } from 'zod';
import { ApiZodBody } from '../common/swagger';
import { Auth } from '../common/auth.decorator';
import type { AuthInfo } from '../common/auth.guard';
import { optUuid, pageQuery, parse, pctStr, reqText } from '../common/validation';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { auditLog, comments, jobProfiles, notifications, settings, userJobProfiles, users } from '../db/schema';
import { isUuid, queryUuid } from '../common/query';

const adminOnly = (a: AuthInfo) => {
  if (a.role !== 'admin') throw new ForbiddenException('Solo un administrador puede hacer esto');
};

const userBody = z.object({
  email: z.string().trim().email(),
  name: reqText,
  role: z.enum(['admin', 'operador', 'consulta']),
  active: z.boolean().default(true),
  isSeller: z.boolean().default(false),
  supervisorId: optUuid,
  commissionPct: pctStr,
  jobProfileIds: z.array(z.coerce.number().int()).default([]),
  password: z.string().min(8, 'mínimo 8 caracteres').optional().or(z.literal('')),
});

const publicUser = {
  id: users.id, email: users.email, name: users.name, role: users.role, active: users.active,
  isSeller: users.isSeller, supervisorId: users.supervisorId, commissionPct: users.commissionPct, createdAt: users.createdAt,
};

/** Valores por defecto de la configuración general. */
export const DEFAULT_SETTINGS: Record<string, unknown> = {
  companyName: 'Mi Empresa',
  emailFrom: 'presupuestos@example.com',
  quoteEmailDays: 7,
  quoteValidityDays: 15,
  usdRate: 1000,
  invoicePointOfSale: 1,
  companyIvaCondition: 'RI',
  // Valores por defecto del cotizador
  quoterBleedMm: 3,
  quoterGripperMm: 10,
  quoterMarginMm: 5,
  quoterSetupSheets: 50,
  quoterWastePct: 3,
};

@Controller()
export class SistemaController {
  constructor(@Inject(DB) private readonly db: Db) {}

  // ----- Usuarios -----
  @Get('users')
  async users() {
    const list = await this.db.select(publicUser).from(users).orderBy(asc(users.name));
    const links = await this.db.select().from(userJobProfiles);
    return list.map((u) => ({ ...u, jobProfileIds: links.filter((l) => l.userId === u.id).map((l) => l.jobProfileId) }));
  }

  @Post('users')
  @ApiZodBody(userBody)
  async createUser(@Body() body: unknown, @Auth() a: AuthInfo) {
    adminOnly(a);
    const { password, jobProfileIds, ...data } = parse(userBody, body);
    if (!password) throw new BadRequestException('La contraseña es obligatoria');
    return this.db.transaction(async (tx) => {
      const [u] = await tx.insert(users).values({ ...data, email: data.email.toLowerCase(), passwordHash: await bcrypt.hash(password, 12) }).returning(publicUser);
      if (jobProfileIds.length) await tx.insert(userJobProfiles).values(jobProfileIds.map((jobProfileId) => ({ userId: u.id, jobProfileId })));
      return u;
    }).catch((e) => {
      if (e?.cause?.code === '23505') throw new ConflictException('Ya existe un usuario con ese email');
      throw e;
    });
  }

  @Put('users/:id')
  @ApiZodBody(userBody)
  async updateUser(@Param('id') id: string, @Body() body: unknown, @Auth() a: AuthInfo) {
    adminOnly(a);
    if (!isUuid(id)) throw new BadRequestException('id: identificador inválido');
    const { password, jobProfileIds, ...data } = parse(userBody, body);
    if (id === a.sub && (data.role !== 'admin' || !data.active)) throw new BadRequestException('No podés quitarte el rol de administrador ni desactivarte');
    return this.db.transaction(async (tx) => {
      const [u] = await tx
        .update(users)
        .set({ ...data, email: data.email.toLowerCase(), updatedAt: new Date(), ...(password ? { passwordHash: await bcrypt.hash(password, 12) } : {}) })
        .where(eq(users.id, id))
        .returning(publicUser);
      if (!u) throw new NotFoundException('Usuario inexistente');
      await tx.delete(userJobProfiles).where(eq(userJobProfiles.userId, id));
      if (jobProfileIds.length) await tx.insert(userJobProfiles).values(jobProfileIds.map((jobProfileId) => ({ userId: id, jobProfileId })));
      return u;
    });
  }

  @Post('me/password')
  async changePassword(@Body() body: unknown, @Auth() a: AuthInfo) {
    const { current, next } = parse(z.object({ current: z.string(), next: z.string().min(8, 'mínimo 8 caracteres') }), body);
    const [u] = await this.db.select().from(users).where(eq(users.id, a.sub));
    if (!u || !(await bcrypt.compare(current, u.passwordHash))) throw new BadRequestException('La contraseña actual no es correcta');
    await this.db.update(users).set({ passwordHash: await bcrypt.hash(next, 12), updatedAt: new Date() }).where(eq(users.id, a.sub));
    return { ok: true };
  }

  @Get('me/job-profiles')
  myProfiles(@Auth() a: AuthInfo) {
    return this.db
      .select({ id: jobProfiles.id, name: jobProfiles.name, type: jobProfiles.type, sectorId: jobProfiles.sectorId })
      .from(userJobProfiles)
      .innerJoin(jobProfiles, eq(jobProfiles.id, userJobProfiles.jobProfileId))
      .where(eq(userJobProfiles.userId, a.sub))
      .orderBy(asc(jobProfiles.name));
  }

  // ----- Configuración -----
  @Get('settings')
  async getSettings() {
    const rows = await this.db.select().from(settings);
    return { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
  }

  @Put('settings')
  async putSettings(@Body() body: unknown, @Auth() a: AuthInfo) {
    adminOnly(a);
    const data = parse(
      z.object({
        companyName: reqText, emailFrom: z.string().email(), quoteEmailDays: z.coerce.number().int().min(1).max(90),
        quoteValidityDays: z.coerce.number().int().min(1).max(365), usdRate: z.coerce.number().positive(),
        invoicePointOfSale: z.coerce.number().int().min(1),
        companyIvaCondition: z.enum(['RI', 'MONO', 'EXENTO']).default('RI'),
        quoterBleedMm: z.coerce.number().min(0).max(50).default(3),
        quoterGripperMm: z.coerce.number().min(0).max(100).default(10),
        quoterMarginMm: z.coerce.number().min(0).max(100).default(5),
        quoterSetupSheets: z.coerce.number().int().min(0).max(5000).default(50),
        quoterWastePct: z.coerce.number().min(0).max(100).default(3),
      }),
      body,
    );
    for (const [key, value] of Object.entries(data)) {
      await this.db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
    }
    return this.getSettings();
  }

  // ----- Comentarios (feed por entidad) -----
  @Get('comments/:entity/:entityId')
  listComments(@Param('entity') entity: string, @Param('entityId') entityId: string) {
    return this.db
      .select({ id: comments.id, body: comments.body, createdAt: comments.createdAt, user: { id: users.id, name: users.name } })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.userId))
      .where(and(eq(comments.entity, entity), eq(comments.entityId, entityId)))
      .orderBy(asc(comments.createdAt));
  }

  @Post('comments/:entity/:entityId')
  async addComment(@Param('entity') entity: string, @Param('entityId') entityId: string, @Body() body: unknown, @Auth() a: AuthInfo) {
    const { text } = parse(z.object({ text: z.string().trim().min(1).max(4000) }), body);
    const [c] = await this.db.insert(comments).values({ entity, entityId, userId: a.sub, body: text }).returning();
    return c;
  }

  // ----- Notificaciones -----
  @Get('notifications')
  async myNotifications(@Auth() a: AuthInfo, @Query('unread') unread?: string) {
    const cond: SQL[] = [eq(notifications.userId, a.sub)];
    if (unread === 'true') cond.push(isNull(notifications.readAt));
    const [items, [{ unreadCount }]] = await Promise.all([
      this.db.select().from(notifications).where(and(...cond)).orderBy(desc(notifications.id)).limit(50),
      this.db.select({ unreadCount: count() }).from(notifications).where(and(eq(notifications.userId, a.sub), isNull(notifications.readAt))),
    ]);
    return { items, unread: unreadCount };
  }

  @Post('notifications/read')
  async markRead(@Body() body: unknown, @Auth() a: AuthInfo) {
    const { ids } = parse(z.object({ ids: z.array(z.number().int()).optional() }), body ?? {});
    const cond = [eq(notifications.userId, a.sub), isNull(notifications.readAt)];
    if (ids?.length) cond.push(inArray(notifications.id, ids));
    await this.db.update(notifications).set({ readAt: new Date() }).where(and(...cond));
    return { ok: true };
  }

  // ----- Auditoría -----
  @Get('audit')
  async audit(@Query() q: Record<string, string>, @Auth() a: AuthInfo) {
    adminOnly(a);
    const { page, rows } = parse(pageQuery, q);
    const cond: SQL[] = [];
    const userId = queryUuid(q, 'userId');
    if (userId) cond.push(eq(auditLog.userId, userId));
    const where = cond.length ? and(...cond) : undefined;
    const [items, [{ total }]] = await Promise.all([
      this.db
        .select({ log: auditLog, user: { id: users.id, name: users.name } })
        .from(auditLog)
        .leftJoin(users, eq(users.id, auditLog.userId))
        .where(where)
        .orderBy(desc(auditLog.id))
        .limit(rows)
        .offset(page * rows),
      this.db.select({ total: count() }).from(auditLog).where(where),
    ]);
    return { items: items.map((r) => ({ ...r.log, user: r.user?.id ? r.user : null })), total };
  }
}
