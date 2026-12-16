import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import * as m from './mapeos';
import type { MapleCliente, MapleOrden, MaplePresupuesto } from './tipos';

const clienteBase: MapleCliente = {
  Id: 10, Tipo: 1, Nombre: ' ACME ', RazonSocial: 'ACME SA', Estado: 1,
  Documento: { Tipo: 5, Contenido: '30-11111111-1' }, Movil: '', Fijo: '341 555', Email: '',
  Vendedor: { Id: 84 }, RepresentanteDefault: null, CreadoUtc: '2024-03-01T12:00:00.5', Categorias: [{ Id: 1, Nombre: 'Mayorista' }],
};

describe('mapeos de Maple', () => {
  it('convierte un cliente empresa conservando el número de Maple', () => {
    const c = m.cliente(clienteBase, 'uuid-vendedor');
    assert.equal(c.id, 10);
    assert.equal(c.mapleRef, 'cliente:10');
    assert.equal(c.type, 'empresa');
    assert.equal(c.name, 'ACME');
    assert.equal(c.docType, 'CUIT');
    assert.equal(c.email, null);
    assert.equal(c.mobile, null);
    assert.equal(c.phone, '341 555');
    assert.deepEqual(c.categories, ['Mayorista']);
    assert.equal(c.createdAt.toISOString(), '2024-03-01T12:00:00.500Z');
  });

  it('marca tipos de documento desconocidos sin perder el dato', () => {
    const c = m.cliente({ ...clienteBase, Documento: { Tipo: 33, Contenido: '1' } }, null);
    assert.equal(c.docType, 'MAPLE-33');
  });

  it('traduce los estados de presupuesto, incluido "cerrada"', () => {
    const p: MaplePresupuesto = {
      Id: 500, Cliente: { Id: 10 }, Representante: null, CreadoUtc: '2025-01-01T00:00:00', Estado: 5,
      MotivoDenegado: null, NombreMotivoDenegado: null, Creador: null, Responsable: null,
      Producto: { Id: 2 }, Referencia: '', FechaAprobacion: null, CantidadPsups: 1, CantidadPromedio: 500, Pedido: null,
      Precio: { Moneda: 0, Monto: 1000, PorcentajeIVA: null, Excento: null },
    };
    const r = m.presupuesto(p, { contactId: null, responsibleId: null, createdById: 'u', rejectionReasonId: null });
    assert.equal(r.status, 'cerrada');
    assert.equal(r.reference, null);
    assert.throws(() => m.presupuesto({ ...p, Estado: 8 }, { contactId: null, responsibleId: null, createdById: 'u', rejectionReasonId: null }));
  });

  it('arma orden y cotización aprobada desde el listado de órdenes', () => {
    const o: MapleOrden = {
      Id: 37490, CreadoUtc: '2026-12-01T10:00:00', Referencia: 'Folletos', Producto: { Id: 24 }, Representante: null, Estado: 9,
      Cliente: { Id: 3107 }, Cantidad: 2000,
      Precio: { Moneda: 1, Monto: 150000, PorcentajeIVA: null, Excento: false, TipoCotizacion: { Id: 1, Nombre: '1.6' } },
      Creador: { Id: 85 }, FechaTerminado: null, Oportunidad: 53522, Presupuesto: 53522, Cotizacion: 65768,
      Prioritario: true, UltimaFechaEntrega: '2026-12-20T00:00:00', UltimaFechaEntregaCoordinada: null,
    };
    const q = m.cotizacionDeOrden(o, 'u');
    assert.equal(q.mapleRef, 'cotizacion:65768');
    assert.equal(q.currency, 'USD');
    assert.equal(q.amount, '150000');
    assert.equal(q.vatRate, '21');
    const r = m.orden(o, { quoteId: 1, createdById: 'u' });
    assert.equal(r.id, 37490);
    assert.equal(r.status, 'anulado');
    assert.equal(r.deliveryDate, '2026-12-20');
    assert.equal(r.priority, true);
    assert.equal(m.orden({ ...o, Oportunidad: 0 }, { quoteId: 1, createdById: 'u' }).opportunityId, 53522);
  });

  it('arma la cotización desde el resumen solo si el presupuesto tiene una única cantidad', () => {
    const p: MaplePresupuesto = {
      Id: 7, Cliente: { Id: 1 }, Representante: null, CreadoUtc: '2025-01-01T00:00:00', Estado: 4,
      MotivoDenegado: m.MOTIVO_ENVIO_VENCIDO, NombreMotivoDenegado: 'Se venció el envío', Creador: null, Responsable: null,
      Producto: { Id: 2 }, Referencia: null, FechaAprobacion: null, CantidadPsups: 1, CantidadPromedio: 300, Pedido: null,
      Precio: { Moneda: 0, Monto: 9000, PorcentajeIVA: 10.5, Excento: false },
    };
    const q = m.cotizacionResumen(p, 'u')!;
    assert.equal(q.status, 'vencido');
    assert.equal(q.quantity, 300);
    assert.equal(q.vatRate, '10.5');
    assert.equal(m.cotizacionResumen({ ...p, CantidadPsups: 3 }, 'u'), null);
    assert.equal(m.cotizacionResumen({ ...p, Estado: 0, Precio: null }, 'u')!.status, 'pendiente');
  });

  it('respeta el estado de cada cotización del detalle y marca las vencidas', () => {
    const base = { Id: 9, CreadoUtc: '2026-07-01T00:00:00', Cantidad: 100, Estado: 3, Vencido: false, IdPedido: null, Creador: null, Precio: null };
    assert.equal(m.cotizacionDetalle(1, base, 'u')?.status, 'enviado');
    assert.equal(m.cotizacionDetalle(1, { ...base, Vencido: true }, 'u')?.status, 'vencido');
    assert.equal(m.cotizacionDetalle(1, { ...base, Estado: 4, Vencido: true }, 'u')?.status, 'aprobado');
    assert.equal(m.cotizacionDetalle(1, { ...base, Cantidad: null }, 'u'), null);
  });

  it('convierte recursos y stock con las unidades de Maple', () => {
    assert.equal(m.tipoMaquina(6), 'offset');
    assert.equal(m.tipoMaquina(2), 'otra');
    assert.equal(m.unidad(1), 'kg');
    assert.equal(m.unidad(99), 'maple-99');
    const item = m.itemMaterial(
      { Id: 5, Tipo: 0, Habilitada: true, Sustrato: { Id: 1 }, Proveedor: null, Cantidad: 1, Formato: { B: 72, H: 102 }, Precio: { Moneda: 0, Monto: 900 }, MinControlStock: 0 },
      { Id: 1, Nombre: 'Ilustración 150', Gramaje: 150, Habilitado: true, Categorias: [] }, null,
    );
    assert.equal(item.name, 'Ilustración 150 72x102 cm');
    assert.equal(item.widthMm, 720);
    assert.equal(item.heightMm, 1020);
    assert.equal(item.grammage, 150);
    const rollo = m.itemMaterial(
      { Id: 6, Tipo: 1, Habilitada: true, Sustrato: { Id: 2, Nombre: 'Vinilo' }, Proveedor: null, Cantidad: 1, Ancho: 160, Largo: { Min: 30, Max: 5000 }, Precio: null, MinControlStock: null },
      undefined, null,
    );
    assert.equal(rollo.unit, 'm');
    assert.equal(rollo.widthMm, 1600);
    assert.equal(rollo.heightMm, null);
  });

  it('convierte producción: tickets, sesiones y suministros', () => {
    const t = m.ticket(
      { Id: 1, Pedido: { Id: 9 }, OP: null, PrioridadOP: 2, Recurso: null, Tarea: { Id: 3, Nombre: 'Laminado' }, Servicio: null, Proceso: null, Titulo: null, Estado: 4, TiempoEstimado: 32.4, CantidadTerminada: 168, Comentarios: '' },
      { sectorId: 1, machineId: null, supplierId: null, outsourced: false, createdAt: null },
    );
    assert.equal(t.process, 'Laminado');
    assert.equal(t.status, 'terminado');
    assert.equal(t.estimatedMinutes, 32);
    assert.equal(t.description, null);
    assert.equal(m.sesion({ Id: 1, Ticket: null, TareaPersistente: null, Usuario: null, FechaInicio: null, FechaFin: null, CantidadRealizada: null }, { userId: 'u', ticketId: null }), null);
    const sx = { Id: 2, Pedido: { Id: 9 }, Estado: 4, Tipo: 0, PresentacionSustrato: null, PresentacionInsumo: { Id: 281 }, Demanda: 59.4, Proveedor: null, Comentarios: '' };
    assert.equal(m.refItemSuministro(sx), 'presentacionInsumo:281');
    const r = m.suministro(sx, { itemId: 1, supplierId: null, createdById: 'u', createdAt: null });
    assert.equal(r.status, 'consumido');
    assert.equal(r.consumed, '59.4');
  });

  it('ignora fechas vacías o inválidas', () => {
    assert.equal(m.fecha(null), null);
    assert.equal(m.fecha('0001-01-01T00:00:00'), null);
    assert.equal(m.dia('basura'), null);
  });
});
