import { BadRequestException, Body, ConflictException, Controller, Get, Inject, Module, NotFoundException, Param, Post, Put, Query } from '@nestjs/common';
import { and, asc, count, desc, eq, ilike, inArray, or, SQL, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ApiZodBody } from '../common/swagger';
import { Auth } from '../common/auth.decorator';
import type { AuthInfo } from '../common/auth.guard';
import { crudController } from '../common/crud';
import { active, idParam, moneyStr, optDate, optEmail, optInt, optText, pageQuery, parse, reqText } from '../common/validation';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { items, lots, orders, requisitions, stockMovements, suppliers, users, warehouses } from '../db/schema';
import { queryEnum, queryInt } from '../common/query';

export const WarehousesController = crudController({
  path: 'warehouses', table: warehouses, search: ['name'],
  schema: z.object({ name: reqText, address: optText, active }),
});

export const SuppliersController = crudController({
  path: 'suppliers', table: suppliers, search: ['name', 'legalName', 'docNumber', 'email'],
  schema: z.object({ name: reqText, legalName: optText, docNumber: optText, email: optEmail, phone: optText, address: optText, notes: optText, active }),
});

const itemBody = z.object({
  kind: z.enum(['material', 'insumo', 'articulo']),
  name: reqText,
  code: optText,
  category: optText,
  unit: z.string().trim().min(1).max(30).default('unidad'),
  format: optText,
  grammage: optInt,
  widthMm: optInt,
  heightMm: optInt,
  unitCost: moneyStr,
  currency: z.enum(['ARS', 'USD']).default('ARS'),
  minStock: z.coerce.number().min(0).default(0).transform(String),
  supplierId: optInt,
  active,
});

const qty = z.coerce.number().refine((v) => v !== 0, 'la cantidad no puede ser 0');

/** Stock disponible por artículo y depósito = suma de movimientos. */
const stockSum = sql<string>`coalesce(sum(${stockMovements.quantity}), 0)`;

@Controller()
export class StockController {
  constructor(@Inject(DB) private readonly db: Db) {}

  // ----- Artículos (materiales, insumos, otros) con su stock -----
  @Get('items')
  async listItems(@Query() q: Record<string, string>) {
    const { page, rows } = parse(pageQuery, q);
    const cond: SQL[] = [];
    const kind = queryEnum(q, 'kind', items.kind.enumValues);
    if (kind) cond.push(eq(items.kind, kind));
    if (q.search) cond.push(or(ilike(items.name, `%${q.search}%`), ilike(items.code, `%${q.search}%`), ilike(items.category, `%${q.search}%`))!);
    if (q.active !== 'all') cond.push(eq(items.active, q.active !== 'false'));
    const where = cond.length ? and(...cond) : undefined;
    const stock = this.db
      .select({ itemId: stockMovements.itemId, qty: stockSum.as('qty') })
      .from(stockMovements)
      .groupBy(stockMovements.itemId)
      .as('s');
    const reserved = this.db
      .select({ itemId: requisitions.itemId, qty: sql<string>`sum(${requisitions.quantity} - ${requisitions.consumed})`.as('rqty') })
      .from(requisitions)
      .where(inArray(requisitions.status, ['confirmado', 'parcialmente_consumido']))
      .groupBy(requisitions.itemId)
      .as('r');
    const base = this.db
      .select({ item: items, stock: sql<string>`coalesce(${stock.qty}, 0)`, reserved: sql<string>`coalesce(${reserved.qty}, 0)`, supplier: { id: suppliers.id, name: suppliers.name } })
      .from(items)
      .leftJoin(stock, eq(stock.itemId, items.id))
      .leftJoin(reserved, eq(reserved.itemId, items.id))
      .leftJoin(suppliers, eq(suppliers.id, items.supplierId))
      .where(q.low === 'true' ? and(where, sql`coalesce(${stock.qty}, 0) < ${items.minStock}`) : where)
      .$dynamic();
    const [rowsData, [{ total }]] = await Promise.all([
      base.orderBy(asc(items.name)).limit(rows).offset(page * rows),
      this.db.select({ total: count() }).from(items).where(where),
    ]);
    return {
      items: rowsData.map((r) => ({ ...r.item, stock: r.stock, reserved: r.reserved, available: String(Number(r.stock) - Number(r.reserved)), supplier: r.supplier?.id ? r.supplier : null })),
      total,
    };
  }

  @Get('items/:id')
  async getItem(@Param('id') id: string) {
    const iid = parse(idParam, id);
    const [it] = await this.db.select().from(items).where(eq(items.id, iid));
    if (!it) throw new NotFoundException('Artículo inexistente');
    const [byWarehouse, itemLots, movements] = await Promise.all([
      this.db
        .select({ warehouse: { id: warehouses.id, name: warehouses.name }, qty: stockSum })
        .from(stockMovements)
        .innerJoin(warehouses, eq(warehouses.id, stockMovements.warehouseId))
        .where(eq(stockMovements.itemId, iid))
        .groupBy(warehouses.id, warehouses.name),
      this.db
        .select({ lot: lots, qty: sql<string>`(select coalesce(sum(quantity),0) from ${stockMovements} m where m.lot_id = ${lots.id})` })
        .from(lots)
        .where(eq(lots.itemId, iid))
        .orderBy(asc(lots.expiresAt), asc(lots.id)),
      this.db
        .select({ m: stockMovements, user: users.name, warehouse: warehouses.name })
        .from(stockMovements)
        .innerJoin(users, eq(users.id, stockMovements.userId))
        .innerJoin(warehouses, eq(warehouses.id, stockMovements.warehouseId))
        .where(eq(stockMovements.itemId, iid))
        .orderBy(desc(stockMovements.id))
        .limit(50),
    ]);
    return { ...it, byWarehouse, lots: itemLots.map((l) => ({ ...l.lot, qty: l.qty })), movements: movements.map((m) => ({ ...m.m, user: m.user, warehouse: m.warehouse })) };
  }

  @Post('items')
  @ApiZodBody(itemBody)
  async createItem(@Body() body: unknown) {
    const [r] = await this.db.insert(items).values(parse(itemBody, body)).returning();
    return r;
  }

  @Put('items/:id')
  @ApiZodBody(itemBody)
  async updateItem(@Param('id') id: string, @Body() body: unknown) {
    const [r] = await this.db.update(items).set(parse(itemBody, body)).where(eq(items.id, parse(idParam, id))).returning();
    if (!r) throw new NotFoundException('Artículo inexistente');
    return r;
  }

  // ----- Movimientos -----
  /** Ingreso de mercadería: crea el lote si se indica código. */
  @Post('stock/receipts')
  async receive(@Body() body: unknown, @Auth() a: AuthInfo) {
    const d = parse(
      z.object({
        itemId: z.coerce.number().int().positive(), warehouseId: z.coerce.number().int().positive(),
        quantity: z.coerce.number().positive(), lotCode: optText, supplierId: optInt, unitCost: z.union([z.null(), z.literal(''), z.coerce.number().min(0)]).optional(),
        expiresAt: optDate, reference: optText,
      }),
      body,
    );
    return this.db.transaction(async (tx) => {
      let lotId: number | null = null;
      if (d.lotCode) {
        const [lot] = await tx
          .insert(lots)
          .values({ itemId: d.itemId, warehouseId: d.warehouseId, code: d.lotCode, supplierId: d.supplierId, unitCost: typeof d.unitCost === 'number' ? d.unitCost.toFixed(2) : null, receivedAt: new Date().toISOString().slice(0, 10), expiresAt: d.expiresAt })
          .returning();
        lotId = lot.id;
      }
      if (typeof d.unitCost === 'number') await tx.update(items).set({ unitCost: d.unitCost.toFixed(2) }).where(eq(items.id, d.itemId));
      const [m] = await tx
        .insert(stockMovements)
        .values({ itemId: d.itemId, warehouseId: d.warehouseId, lotId, quantity: String(d.quantity), type: 'ingreso', reference: d.reference, userId: a.sub })
        .returning();
      return m;
    });
  }

  /** Ajuste (positivo o negativo), egreso o transferencia entre depósitos. */
  @Post('stock/movements')
  async move(@Body() body: unknown, @Auth() a: AuthInfo) {
    const d = parse(
      z.object({
        type: z.enum(['ajuste', 'egreso', 'transferencia']), itemId: z.coerce.number().int().positive(), warehouseId: z.coerce.number().int().positive(),
        toWarehouseId: optInt, lotId: optInt, quantity: qty, reference: optText,
      }),
      body,
    );
    if (d.type === 'transferencia' && (!d.toWarehouseId || d.toWarehouseId === d.warehouseId)) throw new BadRequestException('Elegí un depósito de destino distinto');
    const amount = d.type === 'ajuste' ? d.quantity : -Math.abs(d.quantity);
    return this.db.transaction(async (tx) => {
      if (amount < 0) await this.ensureStock(tx, d.itemId, d.warehouseId, -amount);
      const base = { itemId: d.itemId, lotId: d.lotId, reference: d.reference, userId: a.sub };
      const [m] = await tx.insert(stockMovements).values({ ...base, warehouseId: d.warehouseId, quantity: String(amount), type: d.type }).returning();
      if (d.type === 'transferencia') await tx.insert(stockMovements).values({ ...base, warehouseId: d.toWarehouseId!, quantity: String(-amount), type: 'transferencia' });
      return m;
    });
  }

  /**
   * Bloquea la fila del artículo hasta el fin de la transacción. Serializa los controles
   * de saldo para que dos egresos simultáneos no dejen el stock en negativo.
   */
  private async lockItem(tx: Pick<Db, 'select'>, itemId: number) {
    const [it] = await tx.select({ id: items.id }).from(items).where(eq(items.id, itemId)).for('update');
    if (!it) throw new BadRequestException('Artículo inexistente');
  }

  private async ensureStock(tx: Pick<Db, 'select'>, itemId: number, warehouseId: number, needed: number) {
    await this.lockItem(tx, itemId);
    const [{ qty: have }] = await tx
      .select({ qty: stockSum })
      .from(stockMovements)
      .where(and(eq(stockMovements.itemId, itemId), eq(stockMovements.warehouseId, warehouseId)));
    if (Number(have) < needed) throw new ConflictException(`Stock insuficiente en el depósito (hay ${Number(have)})`);
  }

  // ----- Suministros: lo que necesita cada orden -----
  @Get('requisitions')
  async listRequisitions(@Query() q: Record<string, string>) {
    const { page, rows } = parse(pageQuery, q);
    const cond: SQL[] = [];
    const status = queryEnum(q, 'status', requisitions.status.enumValues);
    const orderId = queryInt(q, 'orderId');
    const kind = queryEnum(q, 'kind', items.kind.enumValues);
    if (status) cond.push(eq(requisitions.status, status));
    if (orderId) cond.push(eq(requisitions.orderId, orderId));
    if (kind) cond.push(eq(items.kind, kind));
    const where = cond.length ? and(...cond) : undefined;
    const [list, [{ total }]] = await Promise.all([
      this.db
        .select({ r: requisitions, item: { id: items.id, name: items.name, unit: items.unit, kind: items.kind }, supplier: { id: suppliers.id, name: suppliers.name } })
        .from(requisitions)
        .innerJoin(items, eq(items.id, requisitions.itemId))
        .leftJoin(suppliers, eq(suppliers.id, requisitions.supplierId))
        .where(where)
        .orderBy(desc(requisitions.id))
        .limit(rows)
        .offset(page * rows),
      this.db.select({ total: count() }).from(requisitions).innerJoin(items, eq(items.id, requisitions.itemId)).where(where),
    ]);
    return { items: list.map((r) => ({ ...r.r, item: r.item, supplier: r.supplier?.id ? r.supplier : null })), total };
  }

  @Post('requisitions')
  async createRequisition(@Body() body: unknown, @Auth() a: AuthInfo) {
    const d = parse(z.object({ orderId: z.coerce.number().int().positive(), itemId: z.coerce.number().int().positive(), quantity: z.coerce.number().positive(), notes: optText }), body);
    const [o] = await this.db.select({ id: orders.id }).from(orders).where(eq(orders.id, d.orderId));
    if (!o) throw new BadRequestException('Orden inexistente');
    const [r] = await this.db.insert(requisitions).values({ ...d, quantity: String(d.quantity), createdById: a.sub }).returning();
    return r;
  }

  /**
   * Acciones sobre un suministro:
   * - confirmar: reserva si hay stock disponible; si no, queda "sin_stock".
   * - pedir: se pidió al proveedor.
   * - consumir: descuenta stock del depósito (parcial o total).
   * - anular.
   */
  @Post('requisitions/:id/:action')
  async requisitionAction(@Param('id') id: string, @Param('action') action: string, @Body() body: unknown, @Auth() a: AuthInfo) {
    const rid = parse(idParam, id);
    return this.db.transaction(async (tx) => {
      const [r] = await tx.select().from(requisitions).where(eq(requisitions.id, rid)).for('update');
      if (!r) throw new NotFoundException('Suministro inexistente');
      if (r.status === 'consumido' || r.status === 'anulado') throw new ConflictException(`El suministro está ${r.status}`);
      const set = async (patch: Partial<typeof requisitions.$inferInsert>) => (await tx.update(requisitions).set(patch).where(eq(requisitions.id, rid)).returning())[0];
      switch (action) {
        case 'confirmar': {
          await this.lockItem(tx, r.itemId);
          const [{ qty: have }] = await tx.select({ qty: stockSum }).from(stockMovements).where(eq(stockMovements.itemId, r.itemId));
          const [{ qty: res }] = await tx
            .select({ qty: sql<string>`coalesce(sum(${requisitions.quantity} - ${requisitions.consumed}), 0)` })
            .from(requisitions)
            .where(and(eq(requisitions.itemId, r.itemId), inArray(requisitions.status, ['confirmado', 'parcialmente_consumido'])));
          return set({ status: Number(have) - Number(res) >= Number(r.quantity) ? 'confirmado' : 'sin_stock' });
        }
        case 'pedir': {
          const { supplierId } = parse(z.object({ supplierId: optInt }), body ?? {});
          return set({ status: 'pedido', supplierId: supplierId ?? r.supplierId });
        }
        case 'consumir': {
          const d = parse(z.object({ warehouseId: z.coerce.number().int().positive(), quantity: z.coerce.number().positive(), lotId: optInt }), body);
          await this.ensureStock(tx, r.itemId, d.warehouseId, d.quantity);
          await tx.insert(stockMovements).values({ itemId: r.itemId, warehouseId: d.warehouseId, lotId: d.lotId, quantity: String(-d.quantity), type: 'consumo', orderId: r.orderId, requisitionId: r.id, userId: a.sub, reference: `Orden ${r.orderId}` });
          const consumed = Number(r.consumed) + d.quantity;
          return set({ consumed: String(consumed), status: consumed >= Number(r.quantity) ? 'consumido' : 'parcialmente_consumido' });
        }
        case 'anular':
          return set({ status: 'anulado' });
        default:
          throw new BadRequestException('Acción inválida');
      }
    });
  }
}

@Module({ controllers: [WarehousesController, SuppliersController, StockController] })
export class StockModule {}
