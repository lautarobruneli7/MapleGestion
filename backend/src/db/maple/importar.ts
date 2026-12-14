/**
 * Importa a MapleGestion los datos exportados de Maple con scripts/maple/extraer-maple.browser.js.
 *
 *   npm run import:maple -- [carpeta]        (por defecto data/maple-export)
 *
 * - Idempotente: cada registro guarda su referencia de Maple en `maple_ref` y se hace upsert por esa clave.
 * - Una transacción por entidad: si una falla, esa entidad queda como estaba y se informa el error.
 * - Clientes, productos, presupuestos y órdenes conservan su número de Maple como id.
 * - Al final compara los conteos contra los que informó Maple al extraer.
 */
import 'dotenv/config';
import { resolve } from 'node:path';
import { sql } from 'drizzle-orm';
import { createDb, type Db } from '../client';
import * as s from '../schema';
import { leerEntidad, type Lectura } from './fuente';
import * as m from './mapeos';
import type { Conn } from './upsert';
import { ajustarSecuencia, upsertPorMapleRef, verificarIdsLibres } from './upsert';
import type {
  MapleCliente, MapleDetallePresupuesto, MapleFormaPago, MapleOrden, MaplePresupuesto, MapleProducto, MapleSector, MapleVendedor, Ref,
} from './tipos';

interface Resultado { entidad: string; maple: number | null; importados: number; omitidos: number; nota?: string; error?: string }

const dir = resolve(process.argv[2] ?? process.env.MAPLE_EXPORT_DIR ?? 'data/maple-export');
const resultados: Resultado[] = [];
const cache = new Map<string, Lectura<unknown> | null>();

function leer<T>(entidad: string): Lectura<T> | null {
  if (!cache.has(entidad)) cache.set(entidad, leerEntidad<unknown>(dir, entidad));
  return cache.get(entidad) as Lectura<T> | null;
}

async function paso(db: Db, entidad: string, fn: (tx: Conn) => Promise<Omit<Resultado, 'entidad'> | null>) {
  const t0 = Date.now();
  try {
    const r = await db.transaction(fn);
    if (r) resultados.push({ entidad, ...r });
    else resultados.push({ entidad, maple: null, importados: 0, omitidos: 0, nota: 'sin archivo exportado' });
  } catch (e) {
    resultados.push({ entidad, maple: null, importados: 0, omitidos: 0, error: (e as Error).message });
    console.error(`  ${entidad}: ERROR`, (e as Error).message, (e as { cause?: Error }).cause?.message ?? '');
  }
  console.log(`  ${entidad}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

// ---------- Usuarios ----------

const usuarios = new Map<number, string>(); // Id de usuario Maple → uuid local
let usuarioSistema = '';

const usuarioId = (r: Ref | null | undefined): string | null => (r ? usuarios.get(r.Id) ?? null : null);

async function importarUsuarios(db: Conn) {
  const vendedores = leer<MapleVendedor>('vendedores')?.filas ?? [];
  const refs = new Map<number, { nombre: string; email: string | null; vendedor?: MapleVendedor }>();
  const agregar = (r: Ref | null | undefined) => {
    if (r && r.Id > 0 && !refs.has(r.Id)) refs.set(r.Id, { nombre: m.texto(r.Nombre) ?? `Usuario ${r.Id}`, email: m.texto(r.Email) });
  };
  for (const v of vendedores) refs.set(v.Id, { nombre: v.Nombre, email: m.texto(v.Email), vendedor: v });
  for (const v of vendedores) agregar(v.Supervisor);
  for (const p of leer<MaplePresupuesto>('presupuestos')?.filas ?? []) { agregar(p.Creador); agregar(p.Responsable); }
  for (const o of leer<MapleOrden>('ordenes')?.filas ?? []) agregar(o.Creador);
  for (const x of leer<{ Usuario: Ref | null }>('sesiones')?.filas ?? []) agregar(x.Usuario);

  // Emails ya usados por usuarios creados acá: el importado recibe uno de marcador para no chocar.
  const ocupados = new Set(
    (await db.select({ email: s.users.email, ref: s.users.mapleRef }).from(s.users))
      .filter((u) => !u.ref).map((u) => u.email.toLowerCase()),
  );
  const usados = new Set<string>();
  const filas = [...refs.entries()].map(([id, u]) => {
    let email = u.email?.toLowerCase() ?? null;
    if (!email || !/^[^@\s]+@[^@\s]+$/.test(email) || ocupados.has(email) || usados.has(email)) email = `maple-${id}@importado.local`;
    usados.add(email);
    return {
      mapleRef: m.refMaple('usuario', id),
      email,
      name: u.nombre,
      // Sin contraseña utilizable e inactivo: un admin lo habilita y le asigna clave desde Usuarios.
      passwordHash: '!sin-clave',
      role: 'operador' as const,
      active: false,
      isSeller: Boolean(u.vendedor),
    };
  });
  filas.push({
    mapleRef: 'usuario:sistema', email: 'maple-sistema@importado.local', name: 'Importación Maple',
    passwordHash: '!sin-clave', role: 'operador', active: false, isSeller: false,
  });
  const ids = await upsertPorMapleRef(db, s.users, filas, ['name', 'isSeller']);
  for (const [ref, uuid] of ids) {
    const id = Number(ref.split(':')[1]);
    if (Number.isFinite(id)) usuarios.set(id, uuid);
  }
  usuarioSistema = ids.get('usuario:sistema')!;
  // Supervisores de los vendedores.
  for (const v of vendedores) {
    const sup = usuarioId(v.Supervisor);
    if (sup) await db.update(s.users).set({ supervisorId: sup }).where(sql`${s.users.mapleRef} = ${m.refMaple('usuario', v.Id)}`);
  }
  return { maple: null, importados: ids.size, omitidos: 0, nota: `${vendedores.length} vendedores; el resto son creadores/operarios referenciados` };
}

// ---------- Comercial ----------

async function importarFormasPago(db: Conn) {
  const l = leer<MapleFormaPago>('formasPago');
  if (!l) return null;
  const ids = await upsertPorMapleRef(db, s.paymentMethods, l.filas.map(m.formaPago));
  return { maple: l.totalMaple, importados: ids.size, omitidos: 0 };
}

async function importarSectores(db: Conn) {
  const l = leer<MapleSector>('sectores');
  if (!l) return null;
  const filas = l.filas.map((x) => ({ mapleRef: m.refMaple('sector', x.Id), name: x.Nombre, sequence: x.Prioridad ?? 0 }));
  const ids = await upsertPorMapleRef(db, s.sectors, filas);
  return { maple: l.totalMaple, importados: ids.size, omitidos: 0 };
}

async function importarClientes(db: Conn) {
  const l = leer<MapleCliente>('clientes');
  if (!l) return null;
  await verificarIdsLibres(db, 'clients', 'cliente', l.filas.map((c) => c.Id));
  const ids = await upsertPorMapleRef(db, s.clients, l.filas.map((c) => m.cliente(c, usuarioId(c.Vendedor))));
  await ajustarSecuencia(db, 'clients');
  return { maple: l.totalMaple, importados: ids.size, omitidos: 0 };
}

const contactos = new Map<number, number>(); // Id de representante Maple → id local

async function importarContactos(db: Conn) {
  const clientes = leer<MapleCliente>('clientes')?.filas ?? [];
  if (!clientes.length) return null;
  const existentes = new Set(clientes.map((c) => c.Id));
  const reps = new Map<number, { clientId: number; ref: Ref; isDefault: boolean }>();
  for (const c of clientes) {
    if (c.RepresentanteDefault) reps.set(c.RepresentanteDefault.Id, { clientId: c.Id, ref: c.RepresentanteDefault, isDefault: true });
  }
  for (const p of leer<MaplePresupuesto>('presupuestos')?.filas ?? []) {
    if (p.Representante && p.Cliente && !reps.has(p.Representante.Id) && existentes.has(p.Cliente.Id)) {
      reps.set(p.Representante.Id, { clientId: p.Cliente.Id, ref: p.Representante, isDefault: false });
    }
  }
  const filas = [...reps.values()].map((r) => ({
    mapleRef: m.refMaple('representante', r.ref.Id),
    clientId: r.clientId,
    name: m.texto(r.ref.Nombre) ?? `Contacto ${r.ref.Id}`,
    email: m.texto(r.ref.Email),
    isDefault: r.isDefault,
  }));
  const ids = await upsertPorMapleRef(db, s.contacts, filas);
  for (const [ref, id] of ids) contactos.set(Number(ref.split(':')[1]), id);
  return { maple: null, importados: ids.size, omitidos: 0, nota: 'representantes de empresas' };
}

async function importarProductos(db: Conn) {
  const l = leer<MapleProducto>('productos');
  if (!l) return null;
  await verificarIdsLibres(db, 'products', 'producto', l.filas.map((p) => p.Id));
  const ids = await upsertPorMapleRef(db, s.products, l.filas.map(m.producto));
  await ajustarSecuencia(db, 'products');
  return { maple: l.totalMaple, importados: ids.size, omitidos: 0 };
}

/** Ids locales existentes de una tabla con ids de Maple, para descartar referencias huérfanas antes de insertar. */
async function idsDe(db: Conn, tabla: string): Promise<Set<number>> {
  const r = await db.execute(sql.raw(`SELECT id FROM "${tabla}" WHERE maple_ref IS NOT NULL`));
  return new Set(r.rows.map((x) => Number((x as { id: number }).id)));
}

async function importarPresupuestos(db: Conn) {
  const l = leer<MaplePresupuesto>('presupuestos');
  if (!l) return null;
  const clientes = await idsDe(db, 'clients');
  const productos = await idsDe(db, 'products');

  const motivos = new Map<string, string>();
  for (const p of l.filas) {
    const nombre = m.texto(p.NombreMotivoDenegado) ?? (typeof p.MotivoDenegado === 'object' ? m.texto(p.MotivoDenegado?.Nombre) : null);
    if (nombre) motivos.set(nombre.toLowerCase(), nombre);
  }
  const motivoIds = await upsertPorMapleRef(db, s.rejectionReasons,
    [...motivos.entries()].map(([k, nombre]) => ({ mapleRef: m.refMaple('motivoDenegado', k), name: nombre })));

  const validos = l.filas.filter((p) => p.Cliente && clientes.has(p.Cliente.Id) && productos.has(p.Producto.Id));
  await verificarIdsLibres(db, 'opportunities', 'presupuesto', validos.map((p) => p.Id));
  const filas = validos.map((p) => {
    const motivo = m.texto(p.NombreMotivoDenegado);
    return m.presupuesto(p, {
      contactId: p.Representante ? contactos.get(p.Representante.Id) ?? null : null,
      responsibleId: usuarioId(p.Responsable),
      createdById: usuarioId(p.Creador) ?? usuarioSistema,
      rejectionReasonId: motivo ? motivoIds.get(m.refMaple('motivoDenegado', motivo.toLowerCase())) ?? null : null,
    });
  });
  const ids = await upsertPorMapleRef(db, s.opportunities, filas);
  await ajustarSecuencia(db, 'opportunities');
  const omitidos = l.filas.length - validos.length;
  return { maple: l.totalMaple, importados: ids.size, omitidos, nota: omitidos ? 'cliente o producto inexistente en el listado' : undefined };
}

async function importarOrdenes(db: Conn) {
  const l = leer<MapleOrden>('ordenes');
  if (!l) return null;
  const presupuestos = await idsDe(db, 'opportunities');
  const validos = l.filas.filter((o) => presupuestos.has(o.Oportunidad));

  const tipos = new Map<number, string>();
  for (const o of validos) if (o.Precio?.TipoCotizacion) tipos.set(o.Precio.TipoCotizacion.Id, o.Precio.TipoCotizacion.Nombre ?? `Tipo ${o.Precio.TipoCotizacion.Id}`);
  await upsertPorMapleRef(db, s.quoteTypes, [...tipos.entries()].map(([id, name]) => ({ mapleRef: m.refMaple('tipoCotizacion', id), name })), ['name']);

  const tipoIds = await upsertPorMapleRef(db, s.quoteTypes,
    [...tipos.entries()].map(([id, name]) => ({ mapleRef: m.refMaple('tipoCotizacion', id), name })), ['name']);

  // Cotización aprobada de cada orden; una cotización compartida por dos órdenes se duplica con referencia propia.
  const usadas = new Set<number>();
  const refCotizacion = new Map<number, string>();
  for (const o of validos) {
    const compartida = usadas.has(o.Cotizacion) || !o.Cotizacion;
    usadas.add(o.Cotizacion);
    refCotizacion.set(o.Id, compartida ? m.refMaple('cotizacionOrden', o.Id) : m.refMaple('cotizacion', o.Cotizacion));
  }
  const cotizaciones = await upsertPorMapleRef(db, s.quotes,
    validos.map((o) => m.cotizacionDeOrden(o, usuarioId(o.Creador) ?? usuarioSistema, refCotizacion.get(o.Id))));
  await verificarIdsLibres(db, 'orders', 'orden', validos.map((o) => o.Id));
  const filas = validos.map((o) => m.orden(o, {
    quoteId: cotizaciones.get(refCotizacion.get(o.Id)!)!,
    createdById: usuarioId(o.Creador) ?? usuarioSistema,
  }));
  const ids = await upsertPorMapleRef(db, s.orders, filas);
  await ajustarSecuencia(db, 'orders');

  // Tipo de cotización del presupuesto, tomado de su orden.
  const tipoPorPresupuesto = validos
    .filter((o) => o.Precio?.TipoCotizacion)
    .map((o) => [o.Oportunidad, tipoIds.get(m.refMaple('tipoCotizacion', o.Precio!.TipoCotizacion!.Id))!] as const);
  for (let i = 0; i < tipoPorPresupuesto.length; i += 1000) {
    const lote = tipoPorPresupuesto.slice(i, i + 1000);
    await db.execute(sql.raw(`UPDATE opportunities o SET quote_type_id = v.t FROM (VALUES ${lote.map(([op, t]) => `(${op},${t})`).join(',')}) AS v(op, t) WHERE o.id = v.op`));
  }
  const omitidos = l.filas.length - validos.length;
  return { maple: l.totalMaple, importados: ids.size, omitidos, nota: `${cotizaciones.size} cotizaciones aprobadas` + (omitidos ? '; omitidas por presupuesto inexistente' : '') };
}

async function importarCotizaciones(db: Conn) {
  const presupuestos = leer<MaplePresupuesto>('presupuestos');
  if (!presupuestos) return null;
  const existentes = await idsDe(db, 'opportunities');
  const detalle = leer<MapleDetallePresupuesto>('cotizaciones')?.filas ?? [];

  // 1) Detalle exacto (presupuestos con varias cantidades).
  const filasDetalle = detalle
    .filter((d) => existentes.has(d.Oportunidad))
    .flatMap((d) => d.Presupuestos.map((c) => m.cotizacionDetalle(d.Oportunidad, c, usuarioId(c.Creador) ?? usuarioSistema)));
  const idsDetalle = await upsertPorMapleRef(db, s.quotes, filasDetalle);

  // 2) Resumen para los presupuestos que todavía no tienen ninguna cotización (los de una sola cantidad, sin orden).
  // Si un presupuesto ya tiene cotizaciones reales (de su orden, del detalle o cargadas acá), se descarta la del resumen
  // de una corrida anterior. Las del resumen nunca están referenciadas por órdenes.
  await db.execute(sql`
    DELETE FROM quotes r WHERE r.maple_ref LIKE 'cotizacionPresupuesto:%'
      AND EXISTS (SELECT 1 FROM quotes q WHERE q.opportunity_id = r.opportunity_id AND q.id <> r.id
                  AND (q.maple_ref IS NULL OR q.maple_ref NOT LIKE 'cotizacionPresupuesto:%'))`);
  const conCotizacion = new Set(
    (await db.execute(sql`SELECT DISTINCT opportunity_id AS id FROM quotes
      WHERE maple_ref IS NULL OR maple_ref NOT LIKE 'cotizacionPresupuesto:%'`)).rows.map((r) => Number((r as { id: number }).id)),
  );
  const filasResumen = presupuestos.filas
    .filter((p) => existentes.has(p.Id) && !conCotizacion.has(p.Id))
    .map((p) => m.cotizacionResumen(p, usuarioId(p.Creador) ?? usuarioSistema))
    .filter((q): q is NonNullable<typeof q> => q !== null);
  const idsResumen = await upsertPorMapleRef(db, s.quotes, filasResumen);
  const sinDatos = presupuestos.filas.filter((p) => existentes.has(p.Id) && !conCotizacion.has(p.Id)).length - filasResumen.length;
  return {
    maple: null,
    importados: idsDetalle.size + idsResumen.size,
    omitidos: sinDatos,
    nota: `${idsDetalle.size} del detalle, ${idsResumen.size} del resumen; omitidos = presupuestos con varias cantidades sin detalle o sin cantidad`,
  };
}

// ---------- Ejecución ----------

async function main() {
  console.log(`Importando desde ${dir}`);
  const { db, pool } = createDb();
  try {
    await paso(db, 'usuarios', importarUsuarios);
    if (!usuarioSistema) throw new Error('No se pudieron crear los usuarios; se cancela la importación.');
    await paso(db, 'formasPago', importarFormasPago);
    await paso(db, 'sectores', importarSectores);
    await paso(db, 'clientes', importarClientes);
    await paso(db, 'contactos', importarContactos);
    await paso(db, 'productos', importarProductos);
    await paso(db, 'presupuestos', importarPresupuestos);
    await paso(db, 'ordenes', importarOrdenes);
    await paso(db, 'cotizaciones', importarCotizaciones);
  } finally {
    await pool.end();
  }
  console.log('\nEntidad            Maple   Importados  Omitidos  Nota');
  for (const r of resultados) {
    console.log(
      `${r.entidad.padEnd(18)}${String(r.maple ?? '-').padStart(6)}${String(r.importados).padStart(12)}${String(r.omitidos).padStart(10)}  ${r.error ? 'ERROR: ' + r.error : r.nota ?? ''}`,
    );
  }
  const conError = resultados.filter((r) => r.error);
  const descuadre = resultados.filter((r) => !r.error && r.maple !== null && r.importados + r.omitidos !== r.maple);
  if (descuadre.length) console.log(`\nAtención: conteos que no cierran contra Maple: ${descuadre.map((r) => r.entidad).join(', ')}`);
  if (conError.length) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exit(1); });
