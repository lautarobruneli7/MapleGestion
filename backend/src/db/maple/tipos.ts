/** Formas (parciales) de los registros que devuelven los listados de Maple, tal como quedan en los JSON exportados. */

export interface Ref { Id: number; Nombre?: string | null; Tipo?: number | null; Email?: string | null; Sector?: Ref | null }

export interface MapleFormaPago {
  Id: number; Nombre: string; RecargoFijoMN: number; RecargoFijoME: number; RecargoPorcentual: number; Habilitado: boolean; Default: boolean;
}

export interface MapleVendedor {
  Id: number; Nombre: string; Email: string | null; Habilitado: boolean; Supervisor: Ref | null; Imprenta: boolean;
}

export interface MapleCliente {
  Id: number; Tipo: number; Nombre: string; RazonSocial: string | null; Estado: number;
  Documento: { Tipo: number | null; Contenido: string | null } | null;
  Movil: string | null; Fijo: string | null; Email: string | null;
  Vendedor: Ref | null; RepresentanteDefault: Ref | null; CreadoUtc: string; Categorias: (Ref | string)[];
}

export interface MapleProducto {
  Id: number; Nombre: string; Estado: number; Tipo: number; Comentarios: string | null;
  PorcentajeIVA: number | null; Exento: boolean; Categorias: (Ref | string)[];
}

export interface MapleSector { Id: number; Nombre: string; Prioridad: number }

export interface MaplePrecio {
  Moneda: number; Monto: number | null; PorcentajeIVA: number | null; Excento: boolean | null; TipoCotizacion?: Ref | null;
}

export interface MaplePresupuesto {
  Id: number; Cliente: Ref; Representante: Ref | null; CreadoUtc: string; Estado: number;
  MotivoDenegado: number | Ref | null; NombreMotivoDenegado: string | null;
  Creador: Ref | null; Responsable: Ref | null; Producto: Ref; Referencia: string | null;
  FechaAprobacion: string | null; CantidadPsups: number; CantidadPromedio: number | null;
  Pedido: number | null; Precio: MaplePrecio | null;
}

/** Cotización individual (detalle de un presupuesto). */
export interface MapleCotizacion {
  Id: number; CreadoUtc: string; Cantidad: number; Estado: number; Vencido: boolean; IdPedido: number | null;
  Creador: Ref | null; Precio: MaplePrecio | null;
}

export interface MapleDetallePresupuesto { Oportunidad: number; Presupuestos: MapleCotizacion[] }

export interface MapleOrden {
  Id: number; CreadoUtc: string; Referencia: string | null; Producto: Ref; Representante: Ref | null; Estado: number;
  Cliente: Ref; Cantidad: number; Precio: MaplePrecio | null; Creador: Ref | null; FechaTerminado: string | null;
  Oportunidad: number; Presupuesto: number; Cotizacion: number; Prioritario: boolean;
  UltimaFechaEntrega: string | null; UltimaFechaEntregaCoordinada: string | null;
}
