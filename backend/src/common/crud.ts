import { Body, ConflictException, Controller, Delete, Get, Inject, NotFoundException, Param, Post, Put, Query, Type } from '@nestjs/common';
import { and, asc, count, eq, getTableColumns, ilike, or, SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { ZodObject, ZodRawShape } from 'zod';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { pageQuery, parse } from './validation';

type CrudOptions = {
  path: string;
  table: PgTable;
  schema: ZodObject<ZodRawShape>;
  /** Columnas donde busca el parámetro `search`. */
  search?: string[];
  /** Parámetros de query que filtran por igualdad (nombre de columna). */
  filters?: string[];
  orderBy?: string;
  /** Si es true, al marcar un registro como default se desmarcan los demás. */
  singleDefault?: boolean;
};

/**
 * Genera un controlador ABM estándar: listado paginado con búsqueda y filtros,
 * detalle, alta, edición y baja (la baja falla si el registro está en uso).
 */
export function crudController(o: CrudOptions): Type<unknown> {
  const cols = getTableColumns(o.table) as Record<string, any>;
  const id = cols.id;

  @Controller(o.path)
  class CrudController {
    constructor(@Inject(DB) readonly db: Db) {}

    @Get()
    async list(@Query() q: Record<string, string>) {
      const { page, rows } = parse(pageQuery, q);
      const where: SQL[] = [];
      if (q.search && o.search?.length) where.push(or(...o.search.map((c) => ilike(cols[c], `%${q.search}%`)))!);
      for (const f of o.filters ?? []) if (q[f] !== undefined && q[f] !== '') where.push(eq(cols[f], q[f]));
      if (cols.active && q.active !== 'all') where.push(eq(cols.active, q.active !== 'false'));
      const cond = where.length ? and(...where) : undefined;
      const [items, [{ total }]] = await Promise.all([
        this.db.select().from(o.table as any).where(cond).orderBy(asc(cols[o.orderBy ?? 'name'] ?? id)).limit(rows).offset(page * rows),
        this.db.select({ total: count() }).from(o.table as any).where(cond),
      ]);
      return { items, total };
    }

    @Get(':id')
    async get(@Param('id') pid: string) {
      const [r] = await this.db.select().from(o.table as any).where(eq(id, Number(pid)));
      if (!r) throw new NotFoundException('Registro inexistente');
      return r;
    }

    @Post()
    async create(@Body() body: unknown) {
      const data = parse(o.schema, body);
      return this.db.transaction(async (tx) => {
        if (o.singleDefault && (data as any).isDefault) await tx.update(o.table).set({ isDefault: false } as any);
        const [r] = await tx.insert(o.table).values(data as any).returning();
        return r;
      });
    }

    @Put(':id')
    async update(@Param('id') pid: string, @Body() body: unknown) {
      const data = parse(o.schema, body);
      return this.db.transaction(async (tx) => {
        if (o.singleDefault && (data as any).isDefault) await tx.update(o.table).set({ isDefault: false } as any);
        const [r] = await tx.update(o.table).set(data as any).where(eq(id, Number(pid))).returning();
        if (!r) throw new NotFoundException('Registro inexistente');
        return r;
      });
    }

    @Delete(':id')
    async remove(@Param('id') pid: string) {
      try {
        const [r] = await this.db.delete(o.table).where(eq(id, Number(pid))).returning();
        if (!r) throw new NotFoundException('Registro inexistente');
        return { ok: true };
      } catch (e: any) {
        if (e?.cause?.code === '23503' || e?.code === '23503') throw new ConflictException('El registro está en uso; deshabilitalo en lugar de borrarlo');
        throw e;
      }
    }
  }
  Object.defineProperty(CrudController, 'name', { value: `Crud_${o.path.replace(/\W/g, '_')}` });
  return CrudController;
}
