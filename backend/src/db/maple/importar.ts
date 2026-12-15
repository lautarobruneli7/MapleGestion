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
import { inArray, sql } from 'drizzle-orm';
import { createDb, type Db } from '../client';
import * as s from '../schema';
import { leerEntidad, type Lectura } from './fuente';
import * as m from './mapeos';
import type { Conn } from './upsert';
import { ajustarSecuencia, upsertPorMapleRef, verificarIdsLibres } from './upsert';
import type {
  MapleArea, MapleDeposito, MapleEntrega, MapleInsumo, MapleMaquina, MapleMaterial, MaplePresentacionInsumo,
  MaplePresentacionMaterial, MapleProveedor, MapleStock, MapleTroquel,
  MapleCliente, MapleDetallePresupuesto, MapleFormaPago, MapleOrden, MapleRecurso, MapleSesion, MapleSuministro, MapleTicket, MaplePresupuesto, MapleProducto, MapleSector, MapleVendedor, Ref,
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
    // Drizzle envuelve el error de Postgres: se muestra la causa, sin la consulta entera.
    const causa = (e as { cause?: Error }).cause?.message ?? (e as Error).message;
    resultados.push({ entidad, maple: null, importados: 0, omitidos: 0, error: causa.slice(0, 300) });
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

const sectores = new Map<number, number>(); // Id de sector Maple → id local

async function importarSectores(db: Conn) {
  const l = leer<MapleSector>('sectores');
  if (!l) return null;
  const filas = l.filas.map((x) => ({ mapleRef: m.refMaple('sector', x.Id), name: x.Nombre, sequence: x.Prioridad ?? 0 }));
  const ids = await upsertPorMapleRef(db, s.sectors, filas);
  for (const [ref, id] of ids) sectores.set(Number(ref.split(':')[1]), id);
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
  const validos = l.filas.filter((o) => presupuestos.has(m.presupuestoDeOrden(o)));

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
    .map((o) => [m.presupuestoDeOrden(o), tipoIds.get(m.refMaple('tipoCotizacion', o.Precio!.TipoCotizacion!.Id))!] as const);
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
  const detalleSinCantidad = filasDetalle.filter((q) => q === null).length;
  const idsDetalle = await upsertPorMapleRef(db, s.quotes, filasDetalle.filter((q): q is NonNullable<typeof q> => q !== null));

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
    omitidos: sinDatos + detalleSinCantidad,
    nota: `${idsDetalle.size} del detalle, ${idsResumen.size} del resumen; omitidos = ${detalleSinCantidad} cotizaciones del detalle sin cantidad + presupuestos con varias cantidades sin detalle o sin cantidad`,
  };
}

// ---------- Recursos ----------

const porRef = (ids: Map<string, number>) => {
  const r = new Map<number, number>();
  for (const [ref, id] of ids) r.set(Number(ref.split(':')[1]), id);
  return r;
};
const proveedores = new Map<number, number>();
const depositos = new Map<number, number>();

async function importarAreas(db: Conn) {
  const l = leer<MapleArea>('areas');
  if (!l) return null;
  const ids = await upsertPorMapleRef(db, s.areas, l.filas.map((a) => m.area(a, a.Sector ? sectores.get(a.Sector.Id) ?? null : null)));
  return { maple: l.totalMaple, importados: ids.size, omitidos: 0 };
}

async function importarMaquinas(db: Conn) {
  const l = leer<MapleMaquina>('maquinas');
  if (!l) return null;
  const ids = await upsertPorMapleRef(db, s.machines, l.filas.map((x) => m.maquina(x, x.Sector ? sectores.get(x.Sector.Id) ?? null : null)));
  return { maple: l.totalMaple, importados: ids.size, omitidos: 0 };
}

async function importarProveedores(db: Conn) {
  const l = leer<MapleProveedor>('proveedores');
  if (!l) return null;
  const ids = await upsertPorMapleRef(db, s.suppliers, l.filas.map(m.proveedor));
  for (const [k, v] of porRef(ids)) proveedores.set(k, v);
  return { maple: l.totalMaple, importados: ids.size, omitidos: 0 };
}

async function importarDepositos(db: Conn) {
  const l = leer<MapleDeposito>('depositos');
  if (!l) return null;
  const ids = await upsertPorMapleRef(db, s.warehouses, l.filas.map(m.deposito));
  for (const [k, v] of porRef(ids)) depositos.set(k, v);
  return { maple: l.totalMaple, importados: ids.size, omitidos: 0 };
}

async function importarTroqueles(db: Conn) {
  const l = leer<MapleTroquel>('troqueles');
  if (!l) return null;
  // dies.code es único: si Maple repite una referencia, se le agrega el Id.
  const vistos = new Set<string>();
  const filas = l.filas.map((t) => {
    const f = m.troquel(t);
    if (vistos.has(f.code)) f.code = `${f.code} (${t.Id})`;
    vistos.add(f.code);
    return f;
  });
  const ids = await upsertPorMapleRef(db, s.dies, filas);
  return { maple: l.totalMaple, importados: ids.size, omitidos: 0 };
}

// ---------- Stock ----------

const itemsPresentacionInsumo = new Map<number, number>();

async function importarItems(db: Conn) {
  const pm = leer<MaplePresentacionMaterial>('presentacionesMaterial');
  const pi = leer<MaplePresentacionInsumo>('presentacionesInsumo');
  const gen = leer<MapleStock>('stockMateriales');
  if (!pm && !pi && !gen) return null;
  const materiales = new Map((leer<MapleMaterial>('materiales')?.filas ?? []).map((x) => [x.Id, x]));
  const insumos = new Map((leer<MapleInsumo>('insumos')?.filas ?? []).map((x) => [x.Id, x]));
  const prov = (r: { Id: number } | null) => (r ? proveedores.get(r.Id) ?? null : null);
  const filas = [
    ...(pm?.filas ?? []).map((p) => m.itemMaterial(p, materiales.get(p.Sustrato.Id), prov(p.Proveedor))),
    ...(pi?.filas ?? []).map((p) => m.itemInsumo(p, insumos.get(p.Insumo.Id), prov(p.Proveedor))),
    ...(gen?.filas ?? []).map(m.itemGenerico),
  ];
  // Las columnas difieren por tipo de ítem: se insertan por grupo para que el upsert actualice solo lo que trae cada uno.
  let total = 0;
  for (const grupo of ['material', 'insumo', 'articulo'] as const) {
    const ids = await upsertPorMapleRef(db, s.items, filas.filter((f) => f.kind === grupo));
    total += ids.size;
    if (grupo === 'insumo') for (const [k, v] of porRef(ids)) itemsPresentacionInsumo.set(k, v);
  }
  const maple = (pm?.totalMaple ?? 0) + (pi?.totalMaple ?? 0) + (gen?.totalMaple ?? 0);
  return { maple, importados: total, omitidos: 0, nota: 'presentaciones de materiales e insumos + artículos de stock genérico' };
}

/** Saldo actual de cada lote/stock de Maple: un lote local y un movimiento de ingreso por la cantidad vigente. */
async function importarStock(db: Conn) {
  const lotes = leer<MapleStock>('lotesInsumo')?.filas ?? [];
  const generico = leer<MapleStock>('stockMateriales')?.filas ?? [];
  if (!lotes.length && !generico.length) return null;
  const itemsGenericos = porRef(new Map(
    (await db.execute(sql`SELECT id, maple_ref FROM items WHERE maple_ref LIKE 'stockGenerico:%'`)).rows
      .map((r) => [(r as { maple_ref: string }).maple_ref, Number((r as { id: number }).id)]),
  ));
  const fuentes = [
    ...lotes.map((x) => ({ x, ref: m.refMaple('loteInsumo', x.Id), itemId: x.Presentacion ? itemsPresentacionInsumo.get(x.Presentacion.Id) : undefined })),
    ...generico.map((x) => ({ x, ref: m.refMaple('stockGenerico', x.Id), itemId: itemsGenericos.get(x.Id) })),
  ];
  const validas = fuentes.filter((f) => f.itemId && f.x.Deposito && depositos.has(f.x.Deposito.Id));
  const lotIds = await upsertPorMapleRef(db, s.lots, validas.map((f) => ({
    mapleRef: f.ref,
    itemId: f.itemId!,
    warehouseId: depositos.get(f.x.Deposito!.Id)!,
    code: `MAPLE-${f.x.Id}`,
    unitCost: m.decimal(f.x.CostoUnitario),
    receivedAt: m.dia(f.x.FechaCreacionUtc),
    createdAt: m.fecha(f.x.FechaCreacionUtc) ?? new Date(),
  })));
  const movimientos = validas.filter((f) => f.x.Stock).map((f) => ({
    mapleRef: `saldoInicial:${f.ref}`,
    itemId: f.itemId!,
    warehouseId: depositos.get(f.x.Deposito!.Id)!,
    lotId: lotIds.get(f.ref)!,
    quantity: String(f.x.Stock),
    type: 'ingreso' as const,
    reference: 'Saldo importado de Maple',
    userId: usuarioSistema,
  }));
  // Un saldo que en Maple pasó a 0 deja de tener movimiento.
  const vigentes = new Set(movimientos.map((x) => x.mapleRef));
  const anteriores = await db.execute(sql`SELECT maple_ref FROM stock_movements WHERE maple_ref LIKE 'saldoInicial:%'`);
  const obsoletos = anteriores.rows.map((r) => (r as { maple_ref: string }).maple_ref).filter((r) => !vigentes.has(r));
  if (obsoletos.length) await db.delete(s.stockMovements).where(inArray(s.stockMovements.mapleRef, obsoletos));
  await upsertPorMapleRef(db, s.stockMovements, movimientos);
  return {
    maple: lotes.length + generico.length,
    importados: lotIds.size,
    omitidos: fuentes.length - validas.length,
    nota: `${movimientos.length} saldos con stock distinto de 0` + (fuentes.length - validas.length ? '; omitidos sin depósito o ítem' : ''),
  };
}

// ---------- Expedición ----------

async function importarEntregas(db: Conn) {
  const l = leer<MapleEntrega>('entregas');
  if (!l) return null;
  const ordenes = await idsDe(db, 'orders');
  const validas = l.filas.filter((e) => e.Pedido && ordenes.has(e.Pedido.Id));
  const ids = await upsertPorMapleRef(db, s.shipments, validas.map((e) => m.entrega(e, usuarioSistema)));
  return { maple: l.totalMaple, importados: ids.size, omitidos: l.filas.length - validas.length };
}

async function importarSuministros(db: Conn) {
  const l = leer<MapleSuministro>('suministros');
  if (!l) return null;
  const ordenes = await idsDe(db, 'orders');
  const items = new Map(
    (await db.execute(sql`SELECT id, maple_ref FROM items WHERE maple_ref IS NOT NULL`)).rows
      .map((r) => [(r as { maple_ref: string }).maple_ref, Number((r as { id: number }).id)]),
  );
  const creadas = new Map((leer<MapleOrden>('ordenes')?.filas ?? []).map((o) => [o.Id, m.fecha(o.CreadoUtc)]));
  const sinItem = l.filas.filter((x) => x.Pedido && ordenes.has(x.Pedido.Id) && !items.has(m.refItemSuministro(x) ?? ''));
  const validos = l.filas.filter((x) => x.Pedido && ordenes.has(x.Pedido.Id) && items.has(m.refItemSuministro(x) ?? ''));
  const ids = await upsertPorMapleRef(db, s.requisitions, validos.map((x) => m.suministro(x, {
    itemId: items.get(m.refItemSuministro(x)!)!,
    supplierId: x.Proveedor ? proveedores.get(x.Proveedor.Id) ?? null : null,
    createdById: usuarioSistema,
    createdAt: creadas.get(x.Pedido!.Id) ?? null,
  })));
  const omitidos = l.filas.length - validos.length;
  return {
    maple: l.totalMaple, importados: ids.size, omitidos,
    nota: omitidos ? `${sinItem.length} con presentación que ya no existe en Maple; ${omitidos - sinItem.length} sin orden` : undefined,
  };
}

// ---------- Producción ----------

const normalizar = (t: string | null | undefined) => (t ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const tickets = new Map<number, number>(); // Id de ticket Maple → id local

/**
 * Los tickets apuntan a un "recurso productivo" de Maple: máquina, área o proveedor. Las áreas traen su Id de recurso;
 * máquinas y proveedores se vinculan por nombre con el listado de recursos.
 */
async function contextoRecursos(db: Conn) {
  const recursos = new Map((leer<MapleRecurso>('recursos')?.filas ?? []).map((r) => [r.Id, r]));
  const maquinasMaple = leer<MapleMaquina>('maquinas')?.filas ?? [];
  const areasMaple = leer<MapleArea>('areas')?.filas ?? [];
  const locales = async (tabla: string) => porRef(new Map(
    (await db.execute(sql.raw(`SELECT id, maple_ref FROM "${tabla}" WHERE maple_ref IS NOT NULL`))).rows
      .map((r) => [(r as { maple_ref: string }).maple_ref, Number((r as { id: number }).id)]),
  ));
  const maquinasLocal = await locales('machines');
  const proveedoresLocal = await locales('suppliers');
  const maquinaPorNombre = new Map(maquinasMaple.map((x) => [normalizar(x.Nombre), x]));
  const areaPorRecurso = new Map(areasMaple.map((a) => [a.Recurso, a]));
  const proveedorPorNombre = new Map((leer<MapleProveedor>('proveedores')?.filas ?? []).map((p) => [normalizar(p.Nombre), p]));
  const [sinSector] = await upsertPorMapleRef(db, s.sectors, [{ mapleRef: 'sector:sin-sector', name: 'Sin sector (Maple)', sequence: 999 }]).then((m2) => [...m2.values()]);

  return (recurso: { Id: number; Nombre?: string | null; Tipo?: number | null; Sector?: { Id: number } | null } | null) => {
    const r = recurso ? recursos.get(recurso.Id) : undefined;
    const tipo = recurso?.Tipo ?? r?.Tipo ?? null;
    const nombre = normalizar(recurso?.Nombre ?? r?.Nombre);
    const maquina = tipo === 0 ? maquinaPorNombre.get(nombre) : undefined;
    const area = recurso ? areaPorRecurso.get(recurso.Id) : undefined;
    const proveedor = tipo === 2 ? proveedorPorNombre.get(nombre) : undefined;
    const sectorMaple = recurso?.Sector?.Id ?? maquina?.Sector?.Id ?? area?.Sector?.Id;
    return {
      sectorId: (sectorMaple !== undefined ? sectores.get(sectorMaple) : undefined) ?? sinSector,
      machineId: maquina ? maquinasLocal.get(maquina.Id) ?? null : null,
      supplierId: proveedor ? proveedoresLocal.get(proveedor.Id) ?? null : null,
      outsourced: tipo === 2,
    };
  };
}

async function importarTickets(db: Conn) {
  const l = leer<MapleTicket>('tickets');
  if (!l) return null;
  const ordenes = await idsDe(db, 'orders');
  const creadas = new Map((leer<MapleOrden>('ordenes')?.filas ?? []).map((o) => [o.Id, m.fecha(o.CreadoUtc)]));
  const recurso = await contextoRecursos(db);
  const validos = l.filas.filter((t) => t.Pedido && ordenes.has(t.Pedido.Id));
  const ids = await upsertPorMapleRef(db, s.tickets, validos.map((t) =>
    m.ticket(t, { ...recurso(t.Recurso), createdAt: creadas.get(t.Pedido!.Id) ?? null })));
  for (const [k, v] of porRef(ids)) tickets.set(k, v);
  const omitidos = l.filas.length - validos.length;
  return { maple: l.totalMaple, importados: ids.size, omitidos, nota: omitidos ? 'tickets sin orden (tareas internas)' : undefined };
}

async function importarSesiones(db: Conn) {
  const l = leer<MapleSesion>('sesiones');
  if (!l) return null;
  if (!tickets.size) {
    const r = await db.execute(sql`SELECT id, maple_ref FROM tickets WHERE maple_ref IS NOT NULL`);
    for (const x of r.rows as { id: number; maple_ref: string }[]) tickets.set(Number(x.maple_ref.split(':')[1]), Number(x.id));
  }
  const filas = l.filas
    .map((x) => m.sesion(x, { userId: usuarioId(x.Usuario) ?? usuarioSistema, ticketId: x.Ticket ? tickets.get(x.Ticket.Id) ?? null : null }))
    .filter((x): x is NonNullable<typeof x> => x !== null);
  const ids = await upsertPorMapleRef(db, s.workSessions, filas);
  return { maple: l.totalMaple, importados: ids.size, omitidos: l.filas.length - filas.length, nota: 'omitidas = sin fecha de inicio' };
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
    await paso(db, 'areas', importarAreas);
    await paso(db, 'maquinas', importarMaquinas);
    await paso(db, 'proveedores', importarProveedores);
    await paso(db, 'depositos', importarDepositos);
    await paso(db, 'troqueles', importarTroqueles);
    await paso(db, 'items', importarItems);
    await paso(db, 'stock', importarStock);
    await paso(db, 'entregas', importarEntregas);
    await paso(db, 'suministros', importarSuministros);
    await paso(db, 'tickets', importarTickets);
    await paso(db, 'sesiones', importarSesiones);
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
