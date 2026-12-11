/**
 * Datos ficticios para el modo demo (GitHub Pages). Ningún dato corresponde a clientes reales.
 * Las fechas se calculan relativas a "hoy" para que siempre haya cotizaciones vigentes y vencidas.
 */
import type { DemoDb } from './store';

const day = 86_400_000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * day).toISOString();
const date = (offsetDays: number) => iso(offsetDays).slice(0, 10);

export const DEMO_USER = { id: '00000000-0000-4000-8000-000000000001', email: 'demo@gestion.local', name: 'Usuario Demo', role: 'admin' as const };
const VENDEDORA = { id: '00000000-0000-4000-8000-000000000002', email: 'vendedora@gestion.local', name: 'Carla Vendedora', role: 'operador' as const };

export function seed(): DemoDb {
  const u1 = DEMO_USER.id;
  const u2 = VENDEDORA.id;
  const db: DemoDb = {
    seq: { clients: 6, contacts: 5, products: 6, reasons: 4, opportunities: 8, quotes: 16, orders: 3 },
    users: [DEMO_USER, VENDEDORA].map((u) => ({ ...u, active: true })),
    clients: [
      { id: 1, type: 'empresa', name: 'Panadería La Espiga', legalName: 'La Espiga SRL', docType: 'CUIT', docNumber: '30-71000001-9', email: 'compras@laespiga.example', phone: '341 400-1001', mobile: null, address: 'Av. Siempreviva 123, Rosario', origin: 'recomendacion', sellerId: u2, active: true, notes: null, createdAt: iso(-60) },
      { id: 2, type: 'empresa', name: 'Estudio Contable Norte', legalName: 'Norte Asociados SA', docType: 'CUIT', docNumber: '30-71000002-7', email: 'admin@estudionorte.example', phone: '341 400-2002', mobile: null, address: 'Córdoba 1500, Rosario', origin: 'web', sellerId: u1, active: true, notes: 'Factura a fin de mes.', createdAt: iso(-45) },
      { id: 3, type: 'contacto', name: 'Martina Gómez', legalName: null, docType: 'DNI', docNumber: '30111222', email: 'martina@correo.example', phone: null, mobile: '341 155-0003', address: null, origin: 'meta', sellerId: u2, active: true, notes: null, createdAt: iso(-20) },
      { id: 4, type: 'empresa', name: 'Club Atlético Ribera', legalName: 'Asociación Civil Club Ribera', docType: 'CUIT', docNumber: '30-71000004-3', email: 'secretaria@clubribera.example', phone: '341 400-4004', mobile: null, address: 'Ribera 900, Rosario', origin: 'vendedor', sellerId: u1, active: true, notes: null, createdAt: iso(-15) },
      { id: 5, type: 'empresa', name: 'Ferretería El Tornillo', legalName: 'El Tornillo SA', docType: 'CUIT', docNumber: '30-71000005-1', email: null, phone: '341 400-5005', mobile: null, address: null, origin: 'otros', sellerId: null, active: false, notes: 'Cliente inactivo.', createdAt: iso(-120) },
      { id: 6, type: 'contacto', name: 'Lucas Fernández', legalName: null, docType: 'DNI', docNumber: '32444555', email: 'lucas@correo.example', phone: null, mobile: '341 155-0006', address: null, origin: 'linkedin', sellerId: u1, active: true, notes: null, createdAt: iso(-3) },
    ],
    contacts: [
      { id: 1, clientId: 1, name: 'Ana Pérez', position: 'Compras', email: 'ana@laespiga.example', phone: null, isDefault: true, active: true },
      { id: 2, clientId: 1, name: 'Jorge Díaz', position: 'Dueño', email: null, phone: '341 155-1111', isDefault: false, active: true },
      { id: 3, clientId: 2, name: 'Paula Ruiz', position: 'Administración', email: 'paula@estudionorte.example', phone: null, isDefault: true, active: true },
      { id: 4, clientId: 4, name: 'Diego Sosa', position: 'Secretario', email: 'diego@clubribera.example', phone: null, isDefault: true, active: true },
      { id: 5, clientId: 5, name: 'Raúl Medina', position: 'Encargado', email: null, phone: null, isDefault: true, active: true },
    ],
    products: [
      { id: 1, name: 'Tarjetas personales', description: '9x5 cm, ilustración 300 g, 4/4', vatRate: '21', vatExempt: false, active: true, createdAt: iso(-200) },
      { id: 2, name: 'Folletos A5', description: 'Obra 90 g, 4/4', vatRate: '21', vatExempt: false, active: true, createdAt: iso(-200) },
      { id: 3, name: 'Banner roll-up', description: '85x200 cm con estructura', vatRate: '21', vatExempt: false, active: true, createdAt: iso(-200) },
      { id: 4, name: 'Etiquetas autoadhesivas', description: 'Troqueladas, en rollo', vatRate: '21', vatExempt: false, active: true, createdAt: iso(-200) },
      { id: 5, name: 'Libros', description: 'Encuadernación rústica', vatRate: '0', vatExempt: true, active: true, createdAt: iso(-200) },
      { id: 6, name: 'Talonarios', description: 'Duplicado autocopiativo', vatRate: '21', vatExempt: false, active: false, createdAt: iso(-200) },
    ],
    reasons: [
      { id: 1, name: 'Precio alto', active: true },
      { id: 2, name: 'Plazo de entrega', active: true },
      { id: 3, name: 'Eligió otro proveedor', active: true },
      { id: 4, name: 'Sin respuesta', active: false },
    ],
    opportunities: [
      { id: 1, clientId: 1, contactId: 1, productId: 1, responsibleId: u2, createdById: u2, status: 'aprobada', description: 'Tarjetas para el personal', reference: 'OC-1021', notes: null, rejectionReasonId: null, sentAt: iso(-30), approvedAt: iso(-28), createdAt: iso(-32) },
      { id: 2, clientId: 2, contactId: 3, productId: 2, responsibleId: u1, createdById: u1, status: 'aprobada', description: 'Folletos para campaña de ganancias', reference: null, notes: null, rejectionReasonId: null, sentAt: iso(-12), approvedAt: iso(-10), createdAt: iso(-14) },
      { id: 3, clientId: 4, contactId: 4, productId: 3, responsibleId: u1, createdById: u1, status: 'enviada', description: 'Roll-up para la fiesta del club', reference: null, notes: 'Quieren dos diseños.', rejectionReasonId: null, sentAt: iso(-2), approvedAt: null, createdAt: iso(-4) },
      { id: 4, clientId: 3, contactId: null, productId: 1, responsibleId: u2, createdById: u2, status: 'pendiente', description: 'Tarjetas emprendimiento de tortas', reference: null, notes: null, rejectionReasonId: null, sentAt: null, approvedAt: null, createdAt: iso(-1) },
      { id: 5, clientId: 1, contactId: 2, productId: 4, responsibleId: u2, createdById: u2, status: 'denegada', description: 'Etiquetas para frascos', reference: null, notes: null, rejectionReasonId: 1, sentAt: iso(-18), approvedAt: null, createdAt: iso(-20) },
      { id: 6, clientId: 6, contactId: null, productId: 5, responsibleId: u1, createdById: u1, status: 'pendiente', description: 'Libro de poesía, 120 páginas', reference: null, notes: null, rejectionReasonId: null, sentAt: null, approvedAt: null, createdAt: iso(0) },
      { id: 7, clientId: 2, contactId: 3, productId: 1, responsibleId: u1, createdById: u1, status: 'cancelada', description: 'Tarjetas socios nuevos', reference: null, notes: null, rejectionReasonId: null, sentAt: null, approvedAt: null, createdAt: iso(-25) },
      { id: 8, clientId: 4, contactId: 4, productId: 2, responsibleId: u2, createdById: u2, status: 'aprobada', description: 'Folletos torneo de verano', reference: 'Torneo 2027', notes: null, rejectionReasonId: null, sentAt: iso(-6), approvedAt: iso(-5), createdAt: iso(-7) },
    ],
    quotes: [
      { id: 1, opportunityId: 1, quantity: 500, currency: 'ARS', amount: '45000.00', vatRate: '21', vatExempt: false, validUntil: date(-15), notes: null, status: 'omitido', createdById: u2, createdAt: iso(-32) },
      { id: 2, opportunityId: 1, quantity: 1000, currency: 'ARS', amount: '72000.00', vatRate: '21', vatExempt: false, validUntil: date(-15), notes: null, status: 'aprobado', createdById: u2, createdAt: iso(-32) },
      { id: 3, opportunityId: 2, quantity: 2000, currency: 'ARS', amount: '180000.00', vatRate: '21', vatExempt: false, validUntil: date(5), notes: null, status: 'aprobado', createdById: u1, createdAt: iso(-14) },
      { id: 4, opportunityId: 3, quantity: 1, currency: 'ARS', amount: '95000.00', vatRate: '21', vatExempt: false, validUntil: date(10), notes: null, status: 'enviado', createdById: u1, createdAt: iso(-4) },
      { id: 5, opportunityId: 3, quantity: 2, currency: 'ARS', amount: '175000.00', vatRate: '21', vatExempt: false, validUntil: date(10), notes: 'Dos diseños distintos', status: 'enviado', createdById: u1, createdAt: iso(-4) },
      { id: 6, opportunityId: 4, quantity: 250, currency: 'ARS', amount: '28000.00', vatRate: '21', vatExempt: false, validUntil: date(15), notes: null, status: 'cotizado', createdById: u2, createdAt: iso(-1) },
      { id: 7, opportunityId: 4, quantity: 500, currency: 'ARS', amount: null, vatRate: '21', vatExempt: false, validUntil: null, notes: null, status: 'borrador', createdById: u2, createdAt: iso(-1) },
      { id: 8, opportunityId: 4, quantity: 1000, currency: 'ARS', amount: '61000.00', vatRate: '21', vatExempt: false, validUntil: date(-1), notes: 'Vencida a propósito para la demo', status: 'cotizado', createdById: u2, createdAt: iso(-1) },
      { id: 9, opportunityId: 5, quantity: 3000, currency: 'ARS', amount: '120000.00', vatRate: '21', vatExempt: false, validUntil: date(-5), notes: null, status: 'denegado', createdById: u2, createdAt: iso(-20) },
      { id: 10, opportunityId: 6, quantity: 100, currency: 'ARS', amount: null, vatRate: '0', vatExempt: true, validUntil: null, notes: null, status: 'borrador', createdById: u1, createdAt: iso(0) },
      { id: 11, opportunityId: 6, quantity: 300, currency: 'USD', amount: '1450.00', vatRate: '0', vatExempt: true, validUntil: date(20), notes: null, status: 'cotizado', createdById: u1, createdAt: iso(0) },
      { id: 12, opportunityId: 7, quantity: 200, currency: 'ARS', amount: '22000.00', vatRate: '21', vatExempt: false, validUntil: date(-10), notes: null, status: 'omitido', createdById: u1, createdAt: iso(-25) },
      { id: 13, opportunityId: 8, quantity: 1000, currency: 'ARS', amount: '98000.00', vatRate: '21', vatExempt: false, validUntil: date(8), notes: null, status: 'aprobado', createdById: u2, createdAt: iso(-7) },
      { id: 14, opportunityId: 8, quantity: 5000, currency: 'ARS', amount: '310000.00', vatRate: '21', vatExempt: false, validUntil: date(8), notes: null, status: 'omitido', createdById: u2, createdAt: iso(-7) },
      { id: 15, opportunityId: 2, quantity: 5000, currency: 'ARS', amount: '360000.00', vatRate: '21', vatExempt: false, validUntil: date(5), notes: null, status: 'omitido', createdById: u1, createdAt: iso(-14) },
      { id: 16, opportunityId: 3, quantity: 3, currency: 'ARS', amount: null, vatRate: '21', vatExempt: false, validUntil: null, notes: null, status: 'borrador', createdById: u1, createdAt: iso(-4) },
    ],
    orders: [
      { id: 1, opportunityId: 1, quoteId: 2, clientId: 1, productId: 1, quantity: 1000, currency: 'ARS', amount: '72000.00', vatRate: '21', vatExempt: false, reference: 'OC-1021', status: 'entregado', deliveryDate: date(-20), priority: false, cancelReason: null, createdById: u2, createdAt: iso(-28), updatedAt: iso(-20) },
      { id: 2, opportunityId: 2, quoteId: 3, clientId: 2, productId: 2, quantity: 2000, currency: 'ARS', amount: '180000.00', vatRate: '21', vatExempt: false, reference: null, status: 'en_produccion', deliveryDate: date(3), priority: true, cancelReason: null, createdById: u1, createdAt: iso(-10), updatedAt: iso(-2) },
      { id: 3, opportunityId: 8, quoteId: 13, clientId: 4, productId: 2, quantity: 1000, currency: 'ARS', amount: '98000.00', vatRate: '21', vatExempt: false, reference: 'Torneo 2027', status: 'archivos_recibidos', deliveryDate: date(7), priority: false, cancelReason: null, createdById: u2, createdAt: iso(-5), updatedAt: iso(-4) },
    ],
  };
  return db;
}
