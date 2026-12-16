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
  Id: number; CreadoUtc: string; Cantidad: number | null; Estado: number; Vencido: boolean; IdPedido: number | null;
  Creador: Ref | null; Precio: MaplePrecio | null;
}

export interface MapleDetallePresupuesto { Oportunidad: number; Presupuestos: MapleCotizacion[] }

export interface MapleOrden {
  Id: number; CreadoUtc: string; Referencia: string | null; Producto: Ref; Representante: Ref | null; Estado: number;
  Cliente: Ref; Cantidad: number; Precio: MaplePrecio | null; Creador: Ref | null; FechaTerminado: string | null;
  Oportunidad: number; Presupuesto: number; Cotizacion: number; Prioritario: boolean;
  UltimaFechaEntrega: string | null; UltimaFechaEntregaCoordinada: string | null;
}

export interface MapleMonto { Moneda: number; Monto: number | null }

export interface MapleArea { Id: number; Nombre: string; Habilitado: boolean; CostoHora: MapleMonto | null; Sector: Ref | null; Recurso?: number | null }

export interface MapleMaquina {
  Id: number; Nombre: string; Tipo: number; Habilitado: boolean; RangoEspesorMm: { Min: number | null; Max: number | null } | null;
  Sector: Ref | null; CostoHora: MapleMonto | null;
}

export interface MapleProveedor {
  Id: number; Nombre: string; Fijo: string | null; Movil: string | null; Direccion: string | null; RazonSocial: string | null;
  Documento: { Tipo: number | null; Contenido: string | null } | null; Email: string | null;
}

export interface MapleDeposito { Id: number; Nombre: string; Planta: Ref | null; Habilitado: boolean }

export interface MapleMaterial { Id: number; Nombre: string; Gramaje: number | null; Habilitado: boolean; Categorias: (Ref | string)[] }

/** Formato en centímetros (B = base, H = altura). */
export interface MapleFormato { B: number; H: number }

export interface MaplePresentacionMaterial {
  Id: number; Tipo: number; Habilitada: boolean; Sustrato: Ref; Proveedor: Ref | null; Cantidad: number;
  Formato?: MapleFormato | null; Ancho?: number | null; Largo?: { Min: number | null; Max: number | null } | null;
  Precio: MapleMonto | null; MinControlStock: number | null;
}

export interface MapleInsumo { Id: number; Nombre: string; Unidad: number; Habilitado: boolean; Tipo: number; Categorias: (Ref | string)[] }

export interface MaplePresentacionInsumo {
  Id: number; Marca: string | null; CantidadLote: number; Proveedor: Ref | null; Insumo: Ref;
  Precio: MapleMonto | null; PrecioUnitario: MapleMonto | null;
}

export interface MapleStock {
  Id: number; FechaCreacionUtc: string; Nombre?: string; Presentacion?: Ref; Stock: number; Deposito: Ref | null;
  CostoUnitario: number | null; Observaciones: string | null;
}

export interface MapleTroquel {
  Id: number; Referencia: string | null; Habilitado: boolean; Forma: Ref | null; TipoTroquel: number;
  FormatoTroquel: MapleFormato | null; BocasTotales: number | null; Deposito: Ref | null;
}

export interface MapleEntrega {
  Id: number; Pedido: Ref; Cantidad: number; Estado: number; Tipo: number; FechaEntrega: string | null; FechaEntregaReal: string | null;
  FechaCoordinacionUtc: string | null; Direccion: string | null; Cadete: Ref | null; Comentarios: string | null;
}

/** Recurso productivo: máquina (Tipo 0), área (1) o proveedor (2). */
export interface MapleRecurso { Id: number; Nombre: string; Habilitado: boolean; Tipo: number }

export interface MapleTicket {
  Id: number; Pedido: Ref | null; OP: Ref | null; PrioridadOP: number | null; Recurso: Ref | null; Tarea: Ref | null; Servicio: Ref | null;
  Proceso: Ref | null; Titulo: string | null; Estado: number; TiempoEstimado: number | null; CantidadTerminada: number | null;
  Comentarios: string | null;
}

export interface MapleSesion {
  Id: number; Ticket: Ref | null; TareaPersistente: Ref | null; Usuario: Ref | null; FechaInicio: string | null; FechaFin: string | null;
  CantidadRealizada: number | null;
}

export interface MapleSuministro {
  Id: number; Pedido: Ref | null; Estado: number; Tipo: number; PresentacionSustrato: Ref | null; PresentacionInsumo: Ref | null;
  Demanda: number | null; Proveedor: Ref | null; Comentarios: string | null;
}
