import { Module } from '@nestjs/common';
import { z } from 'zod';
import { crudController } from '../common/crud';
import { active, moneyStr, optInt, optNum, optText, reqText } from '../common/validation';
import { areas, cylinders, dies, machines, machineTypeEnum, sectors } from '../db/schema';

export const SectorsController = crudController({
  path: 'sectors', table: sectors, search: ['name'], orderBy: 'sequence',
  schema: z.object({ name: reqText, sequence: z.coerce.number().int().default(0), active }),
});

export const AreasController = crudController({
  path: 'areas', table: areas, search: ['name'], filters: ['sectorId'],
  schema: z.object({ name: reqText, sectorId: optInt, costPerHour: moneyStr, active }),
});

export const MachinesController = crudController({
  path: 'machines', table: machines, search: ['name'], filters: ['sectorId', 'type'],
  schema: z.object({
    name: reqText,
    type: z.enum(machineTypeEnum.enumValues),
    sectorId: optInt,
    costPerHour: moneyStr,
    costPerClick: moneyStr,
    setupMinutes: z.coerce.number().int().min(0).default(0),
    speedPerHour: z.coerce.number().int().min(0).default(0),
    colors: z.coerce.number().int().min(0).default(0),
    maxSheetWidthMm: optInt,
    maxSheetHeightMm: optInt,
    minThicknessMm: optNum,
    maxThicknessMm: optNum,
    active,
  }),
});

export const DiesController = crudController({
  path: 'dies', table: dies, search: ['code', 'name', 'location'], orderBy: 'code',
  schema: z.object({
    code: reqText, name: reqText, type: z.enum(['plano', 'rotativo']).default('plano'),
    widthMm: optInt, heightMm: optInt, unitsPerSheet: z.coerce.number().int().min(1).default(1),
    location: optText, notes: optText, active,
  }),
});

export const CylindersController = crudController({
  path: 'cylinders', table: cylinders, search: ['code'], orderBy: 'code',
  schema: z.object({
    code: reqText, type: z.enum(['impresion', 'magnetico', 'anilox', 'otro']).default('impresion'),
    teeth: optInt, circumferenceMm: optNum, widthMm: optInt, notes: optText, active,
  }),
});

@Module({ controllers: [SectorsController, AreasController, MachinesController, DiesController, CylindersController] })
export class RecursosModule {}
