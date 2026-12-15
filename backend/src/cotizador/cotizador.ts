import { BadRequestException, Body, Controller, Inject, Module, Post } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { ApiZodBody } from '../common/swagger';
import { parse } from '../common/validation';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { areas, dies, items, machines, quoteTypes, settings } from '../db/schema';
import { DEFAULT_SETTINGS } from '../sistema/sistema.controller';
import { computeQuote, ProcessInput } from './engine';

const num = (min = 0) => z.coerce.number().min(min);
const optId = z.union([z.null(), z.literal(''), z.coerce.number().int().positive()]).optional().transform((v) => (v ? v : null));

const body = z.object({
  quantities: z.array(z.coerce.number().int().positive()).min(1, 'Indicá al menos una cantidad').max(10),
  widthMm: num(1), heightMm: num(1),
  bleedMm: num().optional(), gripperMm: num().optional(), marginMm: num().optional(),
  colorsFront: z.coerce.number().int().min(0).max(12).default(4),
  colorsBack: z.coerce.number().int().min(0).max(12).default(0),
  machineId: z.coerce.number().int().positive(),
  paperItemId: z.coerce.number().int().positive(),
  dieId: optId,
  plateItemId: optId,
  setupSheetsPerPass: z.coerce.number().int().min(0).optional(),
  wastePct: num().max(100).optional(),
  quoteTypeId: optId,
  currency: z.enum(['ARS', 'USD']).default('ARS'),
  processes: z.array(z.object({
    name: z.string().trim().min(1).max(100),
    machineId: optId, areaId: optId,
    setupMinutes: num().default(0), perHour: num().default(0),
    basis: z.enum(['pliegos', 'unidades']).default('pliegos'),
    fixedCost: num().default(0), unitCost: num().default(0),
  })).max(30).default([]),
  extras: z.array(z.object({ name: z.string().trim().min(1).max(100), cost: num() })).max(30).default([]),
});

const n = (v: string | number | null | undefined) => Number(v ?? 0);

@Controller('quoter')
export class CotizadorController {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Calcula costos y precio por cantidad. No guarda nada: el resultado se usa para cargar la cotización. */
  @Post('calculate')
  @ApiZodBody(body)
  async calculate(@Body() raw: unknown) {
    const d = parse(body, raw);
    const sets = { ...DEFAULT_SETTINGS, ...Object.fromEntries((await this.db.select().from(settings)).map((s) => [s.key, s.value])) } as Record<string, number>;
    const machineIds = [d.machineId, ...d.processes.map((p) => p.machineId).filter((x): x is number => !!x)];
    const itemIds = [d.paperItemId, d.plateItemId].filter((x): x is number => !!x);
    const areaIds = d.processes.map((p) => p.areaId).filter((x): x is number => !!x);
    const [ms, its, ars, [die], qts] = await Promise.all([
      this.db.select().from(machines).where(inArray(machines.id, machineIds)),
      this.db.select().from(items).where(inArray(items.id, itemIds)),
      areaIds.length ? this.db.select().from(areas).where(inArray(areas.id, areaIds)) : Promise.resolve([]),
      d.dieId ? this.db.select().from(dies).where(eq(dies.id, d.dieId)) : Promise.resolve([]),
      this.db.select().from(quoteTypes).where(d.quoteTypeId ? eq(quoteTypes.id, d.quoteTypeId) : and(eq(quoteTypes.isDefault, true), eq(quoteTypes.active, true))),
    ]);
    const machine = ms.find((m) => m.id === d.machineId);
    const paper = its.find((x) => x.id === d.paperItemId);
    if (!machine) throw new BadRequestException('Máquina inexistente');
    if (!paper) throw new BadRequestException('Papel inexistente');
    const plate = d.plateItemId ? its.find((x) => x.id === d.plateItemId) : null;
    const qt = qts[0];

    const processes: ProcessInput[] = d.processes.map((p) => {
      const m = p.machineId ? ms.find((x) => x.id === p.machineId) : null;
      const a = p.areaId ? ars.find((x) => x.id === p.areaId) : null;
      const res = m ?? a;
      return { ...p, machine: res ? { name: res.name, costPerHour: n(res.costPerHour) } : null };
    });

    const result = computeQuote({
      quantities: d.quantities,
      widthMm: d.widthMm, heightMm: d.heightMm,
      bleedMm: d.bleedMm ?? n(sets.quoterBleedMm), gripperMm: d.gripperMm ?? n(sets.quoterGripperMm), marginMm: d.marginMm ?? n(sets.quoterMarginMm),
      colorsFront: d.colorsFront, colorsBack: d.colorsBack,
      machine: { ...machine, costPerHour: n(machine.costPerHour), costPerClick: n(machine.costPerClick) },
      paper: { ...paper, unitCost: n(paper.unitCost) },
      plate: plate ? { ...plate, unitCost: n(plate.unitCost) } : null,
      dieUnitsPerSheet: die?.unitsPerSheet ?? null,
      setupSheetsPerPass: d.setupSheetsPerPass ?? n(sets.quoterSetupSheets),
      wastePct: d.wastePct ?? n(sets.quoterWastePct),
      processes, extras: d.extras,
      margins: qt
        ? { materials: n(qt.marginMaterialsPct), printing: n(qt.marginPrintingPct), processes: n(qt.marginProcessesPct), extras: n(qt.marginExtrasPct), general: n(qt.marginPct) }
        : { materials: 0, printing: 0, processes: 0, extras: 0, general: 0 },
      usdRate: n(sets.usdRate) || 1,
      currency: d.currency,
    });
    if (result.imposition.poses === 0) throw new BadRequestException(result.warnings.join(' ') || 'La pieza no entra en el pliego');
    if (!qt) result.warnings.push('No hay tipo de cotización por defecto: se calculó sin márgenes.');
    return { ...result, quoteType: qt ? { id: qt.id, name: qt.name } : null, currency: d.currency };
  }
}

@Module({ controllers: [CotizadorController] })
export class CotizadorModule {}
