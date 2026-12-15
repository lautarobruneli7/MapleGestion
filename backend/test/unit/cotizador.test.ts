import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeQuote, fit, QuoterInput } from '../../src/cotizador/engine';

/** Escenario base: el pliego de máquina coincide con la hoja y sólo cuesta el papel. */
const base = (over: Partial<QuoterInput> = {}): QuoterInput => ({
  quantities: [350],
  widthMm: 100,
  heightMm: 100,
  bleedMm: 0,
  gripperMm: 0,
  marginMm: 0,
  colorsFront: 4,
  colorsBack: 0,
  machine: { id: 1, name: 'Offset', type: 'offset', costPerHour: 0, costPerClick: 0, setupMinutes: 0, speedPerHour: 5000, colors: 4, maxSheetWidthMm: 500, maxSheetHeightMm: 700 },
  paper: { id: 1, name: 'Ilustración 150', widthMm: 500, heightMm: 700, unitCost: 100, currency: 'ARS', unit: 'hoja' },
  setupSheetsPerPass: 0,
  wastePct: 0,
  processes: [],
  extras: [],
  margins: { materials: 50, printing: 0, processes: 0, extras: 0, general: 10 },
  usdRate: 1000,
  currency: 'ARS',
  ...over,
});

describe('cotizador: imposición', () => {
  it('prueba las dos orientaciones y se queda con la que entra más', () => {
    assert.deepEqual(fit(500, 700, 100, 100), { count: 35, rotated: false });
    assert.deepEqual(fit(300, 200, 100, 150), { count: 4, rotated: true });
    assert.deepEqual(fit(50, 50, 100, 100), { count: 0, rotated: false });
    assert.deepEqual(fit(0, 700, 100, 100), { count: 0, rotated: false });
  });
});

describe('cotizador: costos', () => {
  it('calcula hojas, papel con margen de materiales y margen general', () => {
    const r = computeQuote(base());
    const q = r.results[0];
    assert.equal(q.sheets, 10);
    assert.equal(q.cost, 1000);
    assert.equal(q.price, 1500);
    assert.equal(q.total, 1650);
    assert.equal(q.unitPrice, 4.7143);
    assert.deepEqual(r.warnings, []);
  });

  it('suma demasía de arranque por pasada y porcentaje de tiraje', () => {
    const r = computeQuote(base({ setupSheetsPerPass: 5, colorsBack: 4, wastePct: 10 }));
    const q = r.results[0];
    // El motor puede elegir otro corte de hoja si sale más barato; la demasía siempre es
    // 2 pasadas × 5 pliegos de arranque + 10 % de los pliegos netos.
    assert.equal(r.imposition.passes, 2);
    assert.equal(q.netMachineSheets, Math.ceil(350 / r.imposition.poses));
    assert.equal(q.wasteSheets, 10 + Math.ceil(q.netMachineSheets * 0.1));
    assert.equal(q.machineSheets, q.netMachineSheets + q.wasteSheets);
    assert.equal(q.sheets, Math.ceil(q.machineSheets / r.imposition.machineSheetsPerPaperSheet));
  });

  it('convierte el costo del papel en dólares a la moneda de la cotización', () => {
    const q = computeQuote(base({ paper: { ...base().paper, unitCost: 1, currency: 'USD' } })).results[0];
    assert.equal(q.cost, 10_000);
  });

  it('las poses del troquel reemplazan la imposición calculada', () => {
    const r = computeQuote(base({ dieUnitsPerSheet: 7 }));
    assert.equal(r.imposition.poses, 7);
    assert.equal(r.results[0].netMachineSheets, 50);
  });

  it('agrega chapas sólo en offset, una por color', () => {
    const plate = { id: 9, name: 'Chapa', unitCost: 10, currency: 'ARS' as const };
    const offset = computeQuote(base({ plate })).results[0].lines.find((l) => l.concept === 'Chapa');
    assert.equal(offset?.cost, 40);
    const digital = computeQuote(base({ plate, machine: { ...base().machine, type: 'digital' } })).results[0];
    assert.equal(digital.lines.find((l) => l.concept === 'Chapa'), undefined);
  });

  it('avisa cuando la pieza no entra en la máquina', () => {
    const r = computeQuote(base({ widthMm: 900, heightMm: 900 }));
    assert.equal(r.imposition.poses, 0);
    assert.ok(r.warnings.length > 0);
  });
});
