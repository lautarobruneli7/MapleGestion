import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Archivo generado por scripts/maple/extraer-maple.browser.js. */
interface ArchivoExportado<T> {
  entidad: string;
  total: number | null;
  filas: T[];
}

export interface Lectura<T> {
  filas: T[];
  /** Cantidad de registros que informó Maple al extraer (para verificar conteos). */
  totalMaple: number | null;
}

/** Lee `maple-<entidad>.json` o sus partes `maple-<entidad>-parteN.json`. Devuelve null si no se extrajo. */
export function leerEntidad<T>(dir: string, entidad: string): Lectura<T> | null {
  if (!existsSync(dir)) throw new Error(`No existe la carpeta de exportación: ${dir}`);
  const patron = new RegExp(`^maple-${entidad}(-parte(\\d+))?\\.json$`);
  const archivos = readdirSync(dir)
    .map((nombre) => ({ nombre, m: patron.exec(nombre) }))
    .filter((a): a is { nombre: string; m: RegExpExecArray } => a.m !== null)
    .sort((a, b) => Number(a.m[2] ?? 0) - Number(b.m[2] ?? 0));
  if (!archivos.length) return null;
  const filas: T[] = [];
  let totalMaple: number | null = null;
  for (const a of archivos) {
    const datos = JSON.parse(readFileSync(join(dir, a.nombre), 'utf8')) as ArchivoExportado<T>;
    if (datos.entidad !== entidad) throw new Error(`${a.nombre}: entidad inesperada ${datos.entidad}`);
    totalMaple = datos.total ?? totalMaple;
    filas.push(...datos.filas);
  }
  // Una misma fila puede repetirse si el listado cambió entre páginas: se conserva la última.
  const porId = new Map<unknown, T>();
  for (const f of filas) porId.set((f as { Id?: unknown }).Id ?? porId.size, f);
  return { filas: [...porId.values()], totalMaple };
}
