import { BadRequestException } from '@nestjs/common';

/**
 * Lectura de filtros de query string. Un valor vacío o ausente se ignora; un valor
 * con formato inválido responde 400 en lugar de llegar a la base y terminar en 500.
 */
type Query = Record<string, string | undefined>;

const present = (q: Query, key: string) => q[key] !== undefined && q[key] !== '';
const bad = (key: string, msg: string) => new BadRequestException(`${key}: ${msg}`);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function queryInt(q: Query, key: string): number | undefined {
  if (!present(q, key)) return undefined;
  const n = Number(q[key]);
  if (!Number.isSafeInteger(n) || n <= 0) throw bad(key, 'debe ser un número entero positivo');
  return n;
}

export function queryUuid(q: Query, key: string): string | undefined {
  if (!present(q, key)) return undefined;
  if (!UUID.test(q[key]!)) throw bad(key, 'identificador inválido');
  return q[key];
}

export function queryEnum<T extends string>(q: Query, key: string, values: readonly T[]): T | undefined {
  if (!present(q, key)) return undefined;
  if (!(values as readonly string[]).includes(q[key]!)) throw bad(key, `valor inválido (opciones: ${values.join(', ')})`);
  return q[key] as T;
}

/** Fecha AAAA-MM-DD válida (rechaza 2026-02-31). */
export function queryDate(q: Query, key: string): string | undefined {
  if (!present(q, key)) return undefined;
  const v = q[key]!;
  if (!ISO_DATE.test(v) || Number.isNaN(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v) throw bad(key, 'fecha inválida (AAAA-MM-DD)');
  return v;
}

export const isUuid = (v: string) => UUID.test(v);
