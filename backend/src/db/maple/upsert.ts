import { getTableColumns, sql } from 'drizzle-orm';
import type { PgColumn, PgTable, PgUpdateSetSource } from 'drizzle-orm/pg-core';
import type { Db } from '../client';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type Conn = Db | Tx;

const LOTE = 1000;

/**
 * Inserta o actualiza filas usando `maple_ref` como clave natural. Devuelve el mapa maple_ref → id local.
 * Idempotente: correrlo de nuevo actualiza las mismas filas en vez de duplicarlas.
 */
export async function upsertPorMapleRef<T extends PgTable & { id: PgColumn; mapleRef: PgColumn }>(
  db: Conn,
  tabla: T,
  filas: (T['$inferInsert'] & { mapleRef: string })[],
  /** Columnas a actualizar si el registro ya existe. Por defecto, todas las que vienen en las filas. */
  actualizar?: string[],
): Promise<Map<string, T['id']['_']['data']>> {
  const ids = new Map<string, T['id']['_']['data']>();
  if (!filas.length) return ids;
  const columnas = getTableColumns(tabla) as Record<string, PgColumn>;
  const claves = (actualizar ?? Object.keys(filas[0])).filter((k) => k !== 'mapleRef' && k !== 'id' && columnas[k]);
  const set = Object.fromEntries(claves.map((k) => [k, sql.raw(`excluded."${columnas[k].name}"`)])) as PgUpdateSetSource<T>;
  for (let i = 0; i < filas.length; i += LOTE) {
    const lote = filas.slice(i, i + LOTE);
    const q = db.insert(tabla).values(lote as T['$inferInsert'][]);
    const res = (await (claves.length
      ? q.onConflictDoUpdate({ target: tabla.mapleRef, set })
      : q.onConflictDoNothing({ target: tabla.mapleRef })
    ).returning({ id: tabla.id, mapleRef: tabla.mapleRef })) as { id: T['id']['_']['data']; mapleRef: string }[];
    for (const r of res) ids.set(r.mapleRef, r.id);
  }
  return ids;
}

/** Tras insertar ids explícitos (números de Maple), mueve la secuencia para que los registros nuevos no choquen. */
export async function ajustarSecuencia(db: Conn, tabla: string) {
  await db.execute(sql.raw(
    `SELECT setval(pg_get_serial_sequence('${tabla}', 'id'), GREATEST((SELECT COALESCE(MAX(id), 0) FROM "${tabla}"), 1))`,
  ));
}

/**
 * Verifica que los ids de Maple que se van a usar como id local no estén ocupados por registros creados a mano
 * (maple_ref distinto). Si lo están, la importación se cancela en vez de pisar datos.
 */
export async function verificarIdsLibres(db: Conn, tabla: string, entidad: string, ids: number[]) {
  if (!ids.length) return;
  const res = await db.execute(sql`
    SELECT id FROM ${sql.identifier(tabla)}
    WHERE id = ANY(${sql.raw(`ARRAY[${ids.map((n) => Math.trunc(n)).join(',')}]::int[]`)})
      AND (maple_ref IS NULL OR maple_ref <> ${entidad} || ':' || id)
    LIMIT 5`);
  if (res.rows.length) {
    const ejemplos = res.rows.map((r) => (r as { id: number }).id).join(', ');
    throw new Error(
      `La tabla ${tabla} ya tiene registros propios con números que usa Maple (ej.: ${ejemplos}). ` +
        'Importá sobre una base nueva o vaciá esa tabla antes.',
    );
  }
}
