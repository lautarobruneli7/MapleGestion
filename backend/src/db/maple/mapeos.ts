/**
 * Conversión de registros de Maple a filas de MapleGestion. Funciones puras (sin base de datos) para poder testearlas.
 * Los códigos de estado salen del bundle de Maple (constantes estadosPedido, estadosOportunidades, estadosProducto, tiposDocumento).
 */
import type { MapleCliente, MapleCotizacion, MapleFormaPago, MapleOrden, MaplePrecio, MaplePresupuesto, MapleProducto, Ref } from './tipos';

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

export const categorias = (cs: (Ref | string)[] | null | undefined): string[] =>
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
    clientId: p.Cliente!.Id,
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

/**
 * La cotización aprobada de una orden, con el Id de cotización de Maple. Si dos órdenes comparten cotización
 * (órdenes reiniciadas), la segunda recibe una referencia propia (`cotizacionOrden:<orden>`) porque orders.quote_id es único.
 */
export function cotizacionDeOrden(o: MapleOrden, createdById: string, mapleRef = refMaple('cotizacion', o.Cotizacion)) {
  return {
    mapleRef,
    opportunityId: o.Oportunidad,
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
    opportunityId: o.Oportunidad,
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
export function cotizacionDetalle(opportunityId: number, c: MapleCotizacion, createdById: string) {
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
