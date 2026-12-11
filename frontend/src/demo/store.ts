/** Base de datos en memoria del modo demo, persistida en localStorage del navegador. */
import { seed } from './seed';

type Role = 'admin' | 'operador' | 'consulta';
export type DUser = { id: string; email: string; name: string; role: Role; active: boolean };
export type DClient = {
  id: number; type: 'contacto' | 'empresa'; name: string; legalName: string | null; docType: string | null; docNumber: string | null;
  email: string | null; phone: string | null; mobile: string | null; address: string | null; origin: string; sellerId: string | null;
  active: boolean; notes: string | null; createdAt: string;
};
export type DContact = { id: number; clientId: number; name: string; position: string | null; email: string | null; phone: string | null; isDefault: boolean; active: boolean };
export type DProduct = { id: number; name: string; description: string | null; vatRate: string; vatExempt: boolean; active: boolean; createdAt: string };
export type DReason = { id: number; name: string; active: boolean };
export type DOpportunity = {
  id: number; clientId: number; contactId: number | null; productId: number; responsibleId: string | null; createdById: string;
  status: 'pendiente' | 'enviada' | 'aprobada' | 'cancelada' | 'denegada'; description: string | null; reference: string | null;
  notes: string | null; rejectionReasonId: number | null; sentAt: string | null; approvedAt: string | null; createdAt: string;
};
export type DQuote = {
  id: number; opportunityId: number; quantity: number; currency: 'ARS' | 'USD'; amount: string | null; vatRate: string; vatExempt: boolean;
  validUntil: string | null; notes: string | null; status: string; createdById: string; createdAt: string;
};
export type DOrder = {
  id: number; opportunityId: number; quoteId: number; clientId: number; productId: number; quantity: number; currency: string;
  amount: string; vatRate: string; vatExempt: boolean; reference: string | null; status: string; deliveryDate: string | null;
  priority: boolean; cancelReason: string | null; createdById: string; createdAt: string; updatedAt: string;
};

export type DemoDb = {
  seq: Record<'clients' | 'contacts' | 'products' | 'reasons' | 'opportunities' | 'quotes' | 'orders', number>;
  users: DUser[]; clients: DClient[]; contacts: DContact[]; products: DProduct[]; reasons: DReason[];
  opportunities: DOpportunity[]; quotes: DQuote[]; orders: DOrder[];
};

const KEY = 'gestion-demo-db-v1';

export function load(): DemoDb {
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as DemoDb;
    } catch {
      /* datos corruptos: se regeneran */
    }
  }
  const db = seed();
  save(db);
  return db;
}

export const save = (db: DemoDb) => localStorage.setItem(KEY, JSON.stringify(db));

export function resetDemo() {
  localStorage.removeItem(KEY);
  localStorage.removeItem('token');
}

export const nextId = (db: DemoDb, table: keyof DemoDb['seq']) => ++db.seq[table];
