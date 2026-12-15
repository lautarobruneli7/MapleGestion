/**
 * Conversión de registros de Maple a filas de MapleGestion. Funciones puras (sin base de datos) para poder testearlas.
 * Los códigos de estado salen del bundle de Maple (constantes estadosPedido, estadosOportunidades, estadosProducto, tiposDocumento).
 */
import type {
  MapleArea, MapleCliente, MapleCotizacion, MapleDeposito, MapleEntrega, MapleFormaPago, MapleInsumo, MapleMaquina, MapleMaterial,
  MapleOrden, MaplePrecio, MaplePresentacionInsumo, MaplePresentacionMaterial, MaplePresupuesto, MapleProducto, MapleProveedor,
  MapleSesion, MapleStock, MapleSuministro, MapleTicket, MapleTroquel,
} from './tipos';

export const ESTADO_ORDEN = {
  0: 'en_espera', 1: 'archivos_recibidos', 2: 'pendiente', 3: 'diseno_a_confirmar', 4: 'archivo_ok',
  5: 'en_produccion', 6: 'terminado', 7: 'entregado', 9: 'anulado',
} as const;

export const ESTADO_PRESUPUESTO = {
  0: 'pendiente', 1: 'enviada', 2: 'aprobada', 3: 'cancelada', 4: 'denegada', 5: 'cerrada',
} as const;

/** estadosPresupuesto de Maple (cada cotización dentro de un presupuesto). */
export const ESTADO_COTIZACION = {
  0: 'borrador', 1: 'pendiente', 2: 'cotizado', 3: 'enviado', 4: 'aprobado', 5: 'denegado', 6: 'omitido', 7: 'vencido',
} as const;

/** Motivo de denegación que Maple asigna solo cuando vence el envío al cliente. */
export const MOTIVO_ENVIO_VENCIDO = -3;

/** tiposDocumento de Maple (solo los que usa la empresa: Argentina y genéricos). */
export const TIPO_DOCUMENTO: Record<number, string> = { 4: 'DNI', 5: 'CUIT', 6: 'DI', 7: 'RT' };

/** Monedas de Maple: 0 = moneda local (ARS en esta instalación), 1 = moneda extranjera (USD). */
export const moneda = (m: number | null | undefined): 'ARS' | 'USD' => (m === 1 ? 'USD' : 'ARS');

export const texto = (v: string | null | undefined): string | null => {
  const t = (v ?? '').trim();
  return t.length ? t : null;
};

export const fecha = (v: string | null | undefined): Date | null => {
  if (!v) return null;
  const d = new Date(/Z$|[+-]\d\d:\d\d$/.test(v) ? v : `${v}Z`);
  return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1900 ? null : d;
};

/** Fecha sin hora (columna date) en formato YYYY-MM-DD. */
export const dia = (v: string | null | undefined): string | null => fecha(v)?.toISOString().slice(0, 10) ?? null;

export const decimal = (v: number | null | undefined, porDefecto: string | null = null): string | null =>
  v === null || v === undefined || Number.isNaN(v) ? porDefecto : String(v);

export const categorias = (cs: ({ Nombre?: string | null } | string)[] | null | undefined): string[] =>
  (cs ?? []).map((c) => (typeof c === 'string' ? c : c.Nombre ?? '')).map((c) => c.trim()).filter(Boolean);

export const refMaple = (entidad: string, id: number | string) => `${entidad}:${id}`;

export function formaPago(f: MapleFormaPago) {
  return {
    mapleRef: refMaple('formaPago', f.Id),
    name: f.Nombre,
    fixedSurchargeArs: decimal(f.RecargoFijoMN, '0')!,
    fixedSurchargeUsd: decimal(f.RecargoFijoME, '0')!,
    surchargePct: decimal(f.RecargoPorcentual, '0')!,
    isDefault: f.Default,
    active: f.Habilitado,
  };
}

export function cliente(c: MapleCliente, vendedorId: string | null) {
  const tipoDoc = c.Documento?.Tipo ?? null;
  return {
    id: c.Id,
    mapleRef: refMaple('cliente', c.Id),
    type: c.Tipo === 1 ? ('empresa' as const) : ('contacto' as const),
    name: texto(c.Nombre) ?? `Cliente ${c.Id}`,
    legalName: texto(c.RazonSocial),
    docType: tipoDoc === null ? null : (TIPO_DOCUMENTO[tipoDoc] ?? `MAPLE-${tipoDoc}`),
    docNumber: texto(c.Documento?.Contenido),
    email: texto(c.Email),
    phone: texto(c.Fijo),
    mobile: texto(c.Movil),
    sellerId: vendedorId,
    // Todos los clientes del listado de Maple vienen con Estado 1; se toma 1 como habilitado.
    active: c.Estado === 1,
    categories: categorias(c.Categorias),
    createdAt: fecha(c.CreadoUtc) ?? new Date(),
  };
}

export function producto(p: MapleProducto) {
  return {
    id: p.Id,
    mapleRef: refMaple('producto', p.Id),
    name: texto(p.Nombre) ?? `Producto ${p.Id}`,
    description: texto(p.Comentarios),
    vatRate: decimal(p.PorcentajeIVA, '21')!,
    vatExempt: p.Exento,
    // estadosProducto: 0 disponible, 1 borrador, 2 deshabilitado.
    active: p.Estado === 0,
    categories: categorias(p.Categorias),
  };
}

export function presupuesto(
  p: MaplePresupuesto,
  ids: { contactId: number | null; responsibleId: string | null; createdById: string; rejectionReasonId: number | null },
) {
  const status = ESTADO_PRESUPUESTO[p.Estado as keyof typeof ESTADO_PRESUPUESTO];
  if (!status) throw new Error(`Presupuesto ${p.Id}: estado desconocido ${p.Estado}`);
  return {
    id: p.Id,
    mapleRef: refMaple('presupuesto', p.Id),
    clientId: p.Cliente.Id,
    contactId: ids.contactId,
    productId: p.Producto.Id,
    responsibleId: ids.responsibleId,
    createdById: ids.createdById,
    status,
    reference: texto(p.Referencia),
    rejectionReasonId: ids.rejectionReasonId,
    approvedAt: fecha(p.FechaAprobacion),
    createdAt: fecha(p.CreadoUtc) ?? new Date(),
  };
}

/** Presupuesto de una orden. En las órdenes anuladas Maple deja Oportunidad en 0 y conserva el Id en Presupuesto. */
export const presupuestoDeOrden = (o: MapleOrden): number => o.Oportunidad || o.Presupuesto;

/**
 * La cotización aprobada de una orden, con el Id de cotización de Maple. Si dos órdenes comparten cotización
 * (órdenes reiniciadas), la segunda recibe una referencia propia (`cotizacionOrden:<orden>`) porque orders.quote_id es único.
 */
export function cotizacionDeOrden(o: MapleOrden, createdById: string, mapleRef = refMaple('cotizacion', o.Cotizacion)) {
  return {
    mapleRef,
    opportunityId: presupuestoDeOrden(o),
    quantity: o.Cantidad,
    currency: moneda(o.Precio?.Moneda),
    amount: decimal(o.Precio?.Monto),
    vatRate: decimal(o.Precio?.PorcentajeIVA, '21')!,
    vatExempt: o.Precio?.Excento ?? false,
    status: 'aprobado' as const,
    createdById,
    createdAt: fecha(o.CreadoUtc) ?? new Date(),
  };
}

export function orden(o: MapleOrden, ids: { quoteId: number; createdById: string }) {
  const status = ESTADO_ORDEN[o.Estado as keyof typeof ESTADO_ORDEN];
  if (!status) throw new Error(`Orden ${o.Id}: estado desconocido ${o.Estado}`);
  const creada = fecha(o.CreadoUtc) ?? new Date();
  return {
    id: o.Id,
    mapleRef: refMaple('orden', o.Id),
    opportunityId: presupuestoDeOrden(o),
    quoteId: ids.quoteId,
    clientId: o.Cliente.Id,
    productId: o.Producto.Id,
    quantity: o.Cantidad,
    currency: moneda(o.Precio?.Moneda),
    amount: decimal(o.Precio?.Monto, '0')!,
    vatRate: decimal(o.Precio?.PorcentajeIVA, '21')!,
    vatExempt: o.Precio?.Excento ?? false,
    reference: texto(o.Referencia),
    status,
    deliveryDate: dia(o.UltimaFechaEntregaCoordinada) ?? dia(o.UltimaFechaEntrega),
    priority: o.Prioritario,
    createdById: ids.createdById,
    createdAt: creada,
    updatedAt: fecha(o.FechaTerminado) ?? creada,
  };
}

const precio = (p: MaplePrecio | null) => ({
  currency: moneda(p?.Moneda),
  amount: decimal(p?.Monto),
  vatRate: decimal(p?.PorcentajeIVA, '21')!,
  vatExempt: p?.Excento ?? false,
});

/** Cotización exacta tomada del detalle del presupuesto. */
/** Devuelve null si la cotización no tiene cantidad (en Maple hay borradores sin cantidad cargada). */
export function cotizacionDetalle(opportunityId: number, c: MapleCotizacion, createdById: string) {
  if (c.Cantidad === null || c.Cantidad === undefined) return null;
  const status = c.Vencido && c.Estado !== 4 ? 'vencido' : ESTADO_COTIZACION[c.Estado as keyof typeof ESTADO_COTIZACION];
  if (!status) throw new Error(`Cotización ${c.Id}: estado desconocido ${c.Estado}`);
  return {
    mapleRef: refMaple('cotizacion', c.Id),
    opportunityId,
    quantity: c.Cantidad,
    ...precio(c.Precio),
    status,
    createdById,
    createdAt: fecha(c.CreadoUtc) ?? new Date(),
  };
}

/**
 * Cotización armada desde el resumen del listado. Solo es exacta cuando el presupuesto tiene una única cotización:
 * en ese caso CantidadPromedio es su cantidad y Precio su precio. El estado se deduce del estado del presupuesto.
 */
export function cotizacionResumen(p: MaplePresupuesto, createdById: string) {
  if (p.CantidadPsups !== 1 || p.CantidadPromedio === null) return null;
  const conPrecio = p.Precio?.Monto !== null && p.Precio?.Monto !== undefined;
  const status = (() => {
    switch (p.Estado) {
      case 0: return conPrecio ? 'cotizado' : 'pendiente';
      case 1: return 'enviado';
      case 2: return 'aprobado';
      case 4: return p.MotivoDenegado === MOTIVO_ENVIO_VENCIDO ? 'vencido' : 'denegado';
      default: return 'omitido';
    }
  })();
  return {
    mapleRef: refMaple('cotizacionPresupuesto', p.Id),
    opportunityId: p.Id,
    quantity: p.CantidadPromedio,
    ...precio(p.Precio),
    status: status as (typeof ESTADO_COTIZACION)[keyof typeof ESTADO_COTIZACION],
    createdById,
    createdAt: fecha(p.CreadoUtc) ?? new Date(),
  };
}

// ---------- Recursos, stock y expedición ----------

/** tiposMaquina de Maple → tipo de máquina local. Lineales, pliegos, variables y "cotizador" no tienen equivalente: quedan como "otra". */
const TIPO_MAQUINA: Record<number, 'offset' | 'digital' | 'filmadora' | 'guillotina' | 'troqueladora'> = {
  5: 'filmadora', 6: 'offset', 7: 'guillotina', 8: 'digital', 9: 'troqueladora',
};
export const tipoMaquina = (t: number) => TIPO_MAQUINA[t] ?? 'otra';

/** Unidades de Maple (Id → código). */
const UNIDADES: Record<number, string> = {
  0: 'unidad', 1: 'kg', 2: 'g', 3: 'mg', 4: 'tn', 5: 'm', 6: 'cm', 7: 'mm', 8: 'l', 9: 'ml', 10: 'm2', 11: 'cm2', 12: 'ejemplar',
  13: 'pliego', 14: 'armado', 15: 'millar', 16: 'hoja', 17: 'bloque', 18: 'chapa', 19: 'impresión', 20: 'pasada', 21: 'paquete',
  22: 'mm2', 23: 'pulgada', 24: 'pulgada2', 25: 'pie', 26: 'pie2', 27: 'talonario', 28: 'bobina', 29: 'resma', 30: 'hora',
  31: 'arreglo', 32: 'postura', 34: 'golpe', 35: 'lb',
};
export const unidad = (u: number | null | undefined) => (u === null || u === undefined ? 'unidad' : UNIDADES[u] ?? `maple-${u}`);

/** Estados de expedición de Maple: mismo orden que shipment_status. */
const ESTADO_ENTREGA = ['sin_confirmar', 'pendiente', 'coordinada', 'facturada', 'en_transito', 'entregada'] as const;

const cmAMm = (cm: number | null | undefined) => (cm === null || cm === undefined || cm <= 0 ? null : Math.round(cm * 10));
const entero = (v: number | null | undefined) => (v === null || v === undefined ? null : Math.round(v));

export function area(a: MapleArea, sectorId: number | null) {
  return {
    mapleRef: refMaple('area', a.Id), name: a.Nombre, sectorId, costPerHour: decimal(a.CostoHora?.Monto, '0')!, active: a.Habilitado,
  };
}

export function maquina(x: MapleMaquina, sectorId: number | null) {
  return {
    mapleRef: refMaple('maquina', x.Id),
    name: x.Nombre,
    type: tipoMaquina(x.Tipo),
    sectorId,
    costPerHour: decimal(x.CostoHora?.Monto, '0')!,
    minThicknessMm: decimal(x.RangoEspesorMm?.Min),
    maxThicknessMm: decimal(x.RangoEspesorMm?.Max),
    active: x.Habilitado,
  };
}

export function proveedor(p: MapleProveedor) {
  return {
    mapleRef: refMaple('proveedor', p.Id),
    name: texto(p.Nombre) ?? `Proveedor ${p.Id}`,
    legalName: texto(p.RazonSocial),
    docNumber: texto(p.Documento?.Contenido),
    email: texto(p.Email),
    phone: texto(p.Fijo) ?? texto(p.Movil),
    address: texto(p.Direccion),
  };
}

export function deposito(d: MapleDeposito) {
  return { mapleRef: refMaple('deposito', d.Id), name: d.Nombre, address: texto(d.Planta?.Nombre), active: d.Habilitado };
}

/** Cada presentación de material (formato + proveedor) es un ítem de stock. Hoja: formato en cm; rollo: ancho en cm. */
export function itemMaterial(p: MaplePresentacionMaterial, material: MapleMaterial | undefined, supplierId: number | null) {
  const nombre = material?.Nombre ?? p.Sustrato.Nombre ?? `Material ${p.Sustrato.Id}`;
  const ancho = p.Formato ? p.Formato.B : p.Ancho;
  const alto = p.Formato ? p.Formato.H : null; // En rollos, Largo es un rango (Min/Max) de largo de corte, no un formato.
  const formato = p.Formato ? `${p.Formato.B}x${p.Formato.H} cm` : p.Ancho ? `rollo ${p.Ancho} cm` : null;
  return {
    mapleRef: refMaple('presentacionMaterial', p.Id),
    kind: 'material' as const,
    name: formato ? `${nombre} ${formato}` : nombre,
    code: `MAT-${p.Id}`,
    category: categorias(material?.Categorias)[0] ?? null,
    unit: p.Formato ? 'hoja' : 'm',
    format: formato,
    grammage: material?.Gramaje && material.Gramaje > 1 ? Math.round(material.Gramaje) : null,
    widthMm: cmAMm(ancho),
    heightMm: cmAMm(alto),
    unitCost: decimal(p.Precio?.Monto, '0')!,
    currency: moneda(p.Precio?.Moneda),
    minStock: decimal(p.MinControlStock, '0')!,
    supplierId,
    active: p.Habilitada && (material?.Habilitado ?? true),
  };
}

export function itemInsumo(p: MaplePresentacionInsumo, insumo: MapleInsumo | undefined, supplierId: number | null) {
  const nombre = insumo?.Nombre ?? p.Insumo.Nombre ?? `Insumo ${p.Insumo.Id}`;
  const marca = texto(p.Marca);
  const precio = p.PrecioUnitario ?? p.Precio;
  return {
    mapleRef: refMaple('presentacionInsumo', p.Id),
    kind: 'insumo' as const,
    name: marca ? `${nombre} (${marca})` : nombre,
    code: `INS-${p.Id}`,
    category: categorias(insumo?.Categorias)[0] ?? null,
    unit: unidad(insumo?.Unidad),
    unitCost: decimal(precio?.Monto, '0')!,
    currency: moneda(precio?.Moneda),
    supplierId,
    active: insumo?.Habilitado ?? true,
  };
}

/** Artículos del "stock genérico" de Maple (productos terminados, etc.): no tienen presentación, se crean como ítem. */
export function itemGenerico(s: MapleStock) {
  return {
    mapleRef: refMaple('stockGenerico', s.Id),
    kind: 'articulo' as const,
    name: texto(s.Nombre) ?? `Artículo ${s.Id}`,
    code: `ART-${s.Id}`,
    unit: 'unidad',
    unitCost: decimal(s.CostoUnitario, '0')!,
  };
}

export function troquel(t: MapleTroquel) {
  return {
    mapleRef: refMaple('troquel', t.Id),
    code: texto(t.Referencia) ?? `T-${t.Id}`,
    name: texto(t.Forma?.Nombre) ?? `Troquel ${t.Id}`,
    widthMm: cmAMm(t.FormatoTroquel?.B),
    heightMm: cmAMm(t.FormatoTroquel?.H),
    unitsPerSheet: entero(t.BocasTotales) ?? 1,
    location: texto(t.Deposito?.Nombre),
    active: t.Habilitado,
  };
}

export function entrega(e: MapleEntrega, createdById: string) {
  const status = ESTADO_ENTREGA[e.Estado];
  if (!status) throw new Error(`Entrega ${e.Id}: estado desconocido ${e.Estado}`);
  return {
    mapleRef: refMaple('entrega', e.Id),
    orderId: e.Pedido.Id,
    quantity: e.Cantidad,
    status,
    scheduledDate: dia(e.FechaEntrega),
    address: texto(e.Direccion),
    carrier: texto(e.Cadete?.Nombre),
    deliveredAt: fecha(e.FechaEntregaReal),
    notes: texto(e.Comentarios),
    createdById,
    createdAt: fecha(e.FechaCoordinacionUtc) ?? fecha(e.FechaEntrega) ?? new Date(),
  };
}

// ---------- Producción ----------

/** estadosTicket de Maple: mismo orden que ticket_status. */
const ESTADO_TICKET = ['en_cola', 'pendiente', 'activo', 'pausado', 'terminado', 'anulado'] as const;

export function ticket(
  t: MapleTicket,
  ids: { sectorId: number; machineId: number | null; supplierId: number | null; outsourced: boolean; createdAt: Date | null },
) {
  const status = ESTADO_TICKET[t.Estado];
  if (!status) throw new Error(`Ticket ${t.Id}: estado desconocido ${t.Estado}`);
  const proceso = texto(t.Proceso?.Nombre) ?? texto(t.Tarea?.Nombre) ?? texto(t.Servicio?.Nombre) ?? texto(t.Titulo) ?? 'Tarea';
  return {
    mapleRef: refMaple('ticket', t.Id),
    orderId: t.Pedido!.Id,
    sectorId: ids.sectorId,
    machineId: ids.machineId,
    process: proceso,
    description: [texto(t.Titulo) !== proceso ? texto(t.Titulo) : null, texto(t.Comentarios)].filter(Boolean).join(' · ') || null,
    sequence: entero(t.PrioridadOP) ?? 1,
    status,
    estimatedMinutes: entero(t.TiempoEstimado),
    quantityDone: entero(t.CantidadTerminada) ?? 0,
    outsourced: ids.outsourced,
    supplierId: ids.supplierId,
    createdAt: ids.createdAt ?? new Date(),
  };
}

export function sesion(x: MapleSesion, ids: { userId: string; ticketId: number | null }) {
  const inicio = fecha(x.FechaInicio);
  if (!inicio) return null;
  return {
    mapleRef: refMaple('sesion', x.Id),
    userId: ids.userId,
    ticketId: ids.ticketId,
    startedAt: inicio,
    endedAt: fecha(x.FechaFin),
    quantity: entero(x.CantidadRealizada),
    notes: x.TareaPersistente ? texto(x.TareaPersistente.Nombre) : null,
  };
}

/** estadosSuministro de Maple (el 6, parcialmente consumido, se agregó después en Maple). */
const ESTADO_SUMINISTRO: Record<number, 'pendiente' | 'sin_stock' | 'pedido' | 'confirmado' | 'consumido' | 'anulado' | 'parcialmente_consumido'> = {
  0: 'pendiente', 1: 'sin_stock', 2: 'pedido', 3: 'confirmado', 4: 'consumido', 5: 'anulado', 6: 'parcialmente_consumido',
};

/** Referencia local del ítem que pide un suministro (presentación de material o de insumo). */
export const refItemSuministro = (x: MapleSuministro) =>
  x.PresentacionSustrato ? refMaple('presentacionMaterial', x.PresentacionSustrato.Id)
    : x.PresentacionInsumo ? refMaple('presentacionInsumo', x.PresentacionInsumo.Id) : null;

export function suministro(x: MapleSuministro, ids: { itemId: number; supplierId: number | null; createdById: string; createdAt: Date | null }) {
  const status = ESTADO_SUMINISTRO[x.Estado];
  if (!status) throw new Error(`Suministro ${x.Id}: estado desconocido ${x.Estado}`);
  const cantidad = decimal(x.Demanda, '0')!;
  return {
    mapleRef: refMaple('suministro', x.Id),
    orderId: x.Pedido!.Id,
    itemId: ids.itemId,
    quantity: cantidad,
    // El listado no trae lo consumido parcial: consumido = demanda completa; el resto, 0.
    consumed: status === 'consumido' ? cantidad : '0',
    status,
    supplierId: ids.supplierId,
    notes: texto(x.Comentarios),
    createdById: ids.createdById,
    createdAt: ids.createdAt ?? new Date(),
  };
}
