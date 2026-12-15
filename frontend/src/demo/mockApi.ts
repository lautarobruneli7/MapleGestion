/**
 * Backend simulado para el modo demo (GitHub Pages no puede correr la API).
 * Replica los endpoints y las reglas de negocio de backend/src, sobre datos guardados en el navegador.
 * Si cambian las reglas del backend, hay que reflejarlas acá para que la demo no mienta.
 */
import { genericApi } from './generic';
import { DEMO_USER } from './seed';
import { DClient, DemoDb, DOpportunity, DQuote, load, nextId, save } from './store';

class HttpError extends Error {}
const notFound = (m: string) => new HttpError(m);
const conflict = (m: string) => new HttpError(m);
const badRequest = (m: string) => new HttpError(m);

type Body = Record<string, unknown>;
type Ctx = { db: DemoDb; params: string[]; query: URLSearchParams; body: Body };
type Handler = (c: Ctx) => unknown;

const OPEN_OPPORTUNITY = ['pendiente', 'enviada'];
const EDITABLE_QUOTE = ['borrador', 'pendiente', 'cotizado', 'enviado'];
const ORDER_STATUSES = ['en_espera', 'archivos_recibidos', 'pendiente', 'diseno_a_confirmar', 'archivo_ok', 'en_produccion', 'terminado', 'entregado', 'anulado'];
const FINAL_ORDER = ['entregado', 'anulado'];

const now = () => new Date().toISOString();
const today = () => now().slice(0, 10);
const isExpired = (q: DQuote) => !!q.validUntil && q.validUntil < today() && (q.status === 'cotizado' || q.status === 'enviado');

// ---------- helpers de validación (equivalentes livianos de los esquemas zod del backend) ----------
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const required = (v: unknown, field: string) => {
  const t = text(v);
  if (!t) throw badRequest(`${field}: Required`);
  return t;
};
const int = (v: unknown, field: string) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`${field}: debe ser un entero positivo`);
  return n;
};
const optInt = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
const isoDate = (v: unknown) => {
  const t = text(v);
  if (t && !/^\d{4}-\d{2}-\d{2}$/.test(t)) throw badRequest('fecha AAAA-MM-DD');
  return t;
};
const contains = (v: string | null | undefined, s: string) => !!v && v.toLowerCase().includes(s.toLowerCase());
const page = <T,>(items: T[], q: URLSearchParams) => {
  const p = Number(q.get('page') ?? 0);
  const rows = Math.min(Number(q.get('rows') ?? 25), 200);
  return { items: items.slice(p * rows, p * rows + rows), total: items.length };
};
const ref = <T extends { id: number | string; name: string }>(x: T | undefined) => (x ? { id: x.id, name: x.name } : null);

// ---------- clientes ----------
function clientInput(b: Body) {
  const type = b.type === 'empresa' ? 'empresa' : b.type === 'contacto' ? 'contacto' : null;
  if (!type) throw badRequest('type: Invalid enum value');
  return {
    type, name: required(b.name, 'name'), legalName: text(b.legalName), docType: text(b.docType), docNumber: text(b.docNumber),
    email: text(b.email), phone: text(b.phone), mobile: text(b.mobile), address: text(b.address),
    origin: text(b.origin) ?? 'vendedor', sellerId: text(b.sellerId), active: b.active !== false, notes: text(b.notes),
  } satisfies Omit<DClient, 'id' | 'createdAt'>;
}
function contactInput(b: Body) {
  return { name: required(b.name, 'name'), position: text(b.position), email: text(b.email), phone: text(b.phone), isDefault: b.isDefault === true, active: b.active !== false };
}
const getClient = (db: DemoDb, id: number) => {
  const c = db.clients.find((x) => x.id === id);
  if (!c) throw notFound('Cliente inexistente');
  return c;
};

// ---------- presupuestos ----------
function oppInput(db: DemoDb, b: Body) {
  const input = {
    clientId: int(b.clientId, 'clientId'), contactId: optInt(b.contactId), productId: int(b.productId, 'productId'),
    responsibleId: text(b.responsibleId), description: text(b.description), reference: text(b.reference), notes: text(b.notes),
  };
  if (!db.clients.some((c) => c.id === input.clientId)) throw badRequest('Cliente inexistente');
  if (input.contactId && !db.contacts.some((c) => c.id === input.contactId && c.clientId === input.clientId)) throw badRequest('El contacto no pertenece al cliente');
  const product = db.products.find((p) => p.id === input.productId);
  if (!product) throw badRequest('Producto inexistente');
  return { input, product };
}
function quoteInput(b: Body) {
  const amount = b.amount === null || b.amount === undefined || b.amount === '' ? null : Number(b.amount);
  if (amount !== null && (Number.isNaN(amount) || amount < 0)) throw badRequest('amount: inválido');
  return {
    quantity: int(b.quantity, 'quantity'), currency: (b.currency === 'USD' ? 'USD' : 'ARS') as 'ARS' | 'USD',
    amount: amount === null ? null : amount.toFixed(2),
    vatRate: b.vatRate === undefined || b.vatRate === '' ? undefined : String(Number(b.vatRate)),
    vatExempt: typeof b.vatExempt === 'boolean' ? b.vatExempt : undefined,
    validUntil: isoDate(b.validUntil), notes: text(b.notes),
  };
}
function insertQuote(db: DemoDb, opportunityId: number, q: ReturnType<typeof quoteInput>, product: { vatRate: string; vatExempt: boolean }) {
  const quote: DQuote = {
    ...q, id: nextId(db, 'quotes'), opportunityId, vatRate: q.vatRate ?? product.vatRate, vatExempt: q.vatExempt ?? product.vatExempt,
    status: q.amount === null ? 'borrador' : 'cotizado', createdById: DEMO_USER.id, createdAt: now(),
  };
  db.quotes.push(quote);
  return quote;
}
function openOpportunity(db: DemoDb, id: number) {
  const o = db.opportunities.find((x) => x.id === id);
  if (!o) throw notFound('Presupuesto inexistente');
  if (!OPEN_OPPORTUNITY.includes(o.status)) throw conflict(`El presupuesto está ${o.status} y no admite cambios`);
  return o;
}
function oppFilter(db: DemoDb, q: URLSearchParams, withStatus = true) {
  const status = q.get('status'), from = q.get('from'), to = q.get('to'), clientId = q.get('clientId'), responsibleId = q.get('responsibleId'), search = q.get('search')?.trim();
  return db.opportunities.filter((o) => {
    if (withStatus && status && o.status !== status) return false;
    if (from && o.createdAt < new Date(from).toISOString()) return false;
    if (to && o.createdAt >= new Date(new Date(to).getTime() + 86_400_000).toISOString()) return false;
    if (clientId && o.clientId !== Number(clientId)) return false;
    if (responsibleId && o.responsibleId !== responsibleId) return false;
    if (search) {
      const client = db.clients.find((c) => c.id === o.clientId);
      const product = db.products.find((p) => p.id === o.productId);
      const asId = Number(search);
      if (!(contains(client?.name, search) || contains(o.description, search) || contains(o.reference, search) || contains(product?.name, search) || (Number.isInteger(asId) && asId === o.id))) return false;
    }
    return true;
  });
}
function closeOpportunity(db: DemoDb, id: number, status: 'denegada' | 'cancelada', quoteStatus: string, reasonId: number | null) {
  const o = openOpportunity(db, id);
  db.quotes.filter((q) => q.opportunityId === id && EDITABLE_QUOTE.includes(q.status)).forEach((q) => (q.status = quoteStatus));
  Object.assign(o, { status, rejectionReasonId: reasonId });
  return o;
}
const user = (db: DemoDb, id: string | null) => {
  const u = db.users.find((x) => x.id === id);
  return u ? { id: u.id, name: u.name } : null;
};

// ---------- órdenes ----------
const orderView = (db: DemoDb, o: DemoDb['orders'][number]) => ({
  ...o, client: ref(db.clients.find((c) => c.id === o.clientId)), product: ref(db.products.find((p) => p.id === o.productId)),
});
const getOrder = (db: DemoDb, id: number) => {
  const o = db.orders.find((x) => x.id === id);
  if (!o) throw notFound('Orden inexistente');
  return o;
};

const routes: [string, RegExp, Handler][] = [
  ['POST', /^\/auth\/login$/, () => ({ accessToken: 'demo-token', user: DEMO_USER })],
  ['GET', /^\/auth\/me$/, () => DEMO_USER],
  ['GET', /^\/health$/, () => ({ status: 'ok', demo: true })],

  ['GET', /^\/clients$/, ({ db, query }) => {
    const search = query.get('search')?.trim(), type = query.get('type'), active = query.get('active');
    const list = db.clients
      .filter((c) => !search || contains(c.name, search) || contains(c.legalName, search) || contains(c.docNumber, search) || contains(c.email, search))
      .filter((c) => !(type === 'contacto' || type === 'empresa') || c.type === type)
      .filter((c) => active === 'all' || c.active === (active !== 'false'))
      .sort((a, b) => (query.get('sort') === 'recent' ? b.createdAt.localeCompare(a.createdAt) : a.name.localeCompare(b.name)))
      .map((c) => ({ ...c, seller: user(db, c.sellerId) }));
    return page(list, query);
  }],
  ['GET', /^\/clients\/(\d+)$/, ({ db, params }) => {
    const c = getClient(db, Number(params[0]));
    const cts = db.contacts.filter((x) => x.clientId === c.id).sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name));
    return { ...c, contacts: cts };
  }],
  ['POST', /^\/clients$/, ({ db, body }) => {
    const c = { ...clientInput(body), id: nextId(db, 'clients'), createdAt: now() };
    db.clients.push(c);
    return c;
  }],
  ['PUT', /^\/clients\/(\d+)$/, ({ db, params, body }) => Object.assign(getClient(db, Number(params[0])), clientInput(body))],
  ['POST', /^\/clients\/(\d+)\/contacts$/, ({ db, params, body }) => {
    const clientId = Number(params[0]);
    getClient(db, clientId);
    const data = contactInput(body);
    if (data.isDefault) db.contacts.filter((c) => c.clientId === clientId).forEach((c) => (c.isDefault = false));
    const c = { ...data, id: nextId(db, 'contacts'), clientId };
    db.contacts.push(c);
    return c;
  }],
  ['PUT', /^\/clients\/(\d+)\/contacts\/(\d+)$/, ({ db, params, body }) => {
    const clientId = Number(params[0]);
    const c = db.contacts.find((x) => x.id === Number(params[1]) && x.clientId === clientId);
    if (!c) throw notFound('Contacto inexistente');
    const data = contactInput(body);
    if (data.isDefault) db.contacts.filter((x) => x.clientId === clientId).forEach((x) => (x.isDefault = false));
    return Object.assign(c, data);
  }],

  ['GET', /^\/products$/, ({ db, query }) => {
    const search = query.get('search')?.trim(), active = query.get('active');
    const list = db.products
      .filter((p) => !search || contains(p.name, search))
      .filter((p) => active === 'all' || p.active === (active !== 'false'))
      .sort((a, b) => a.name.localeCompare(b.name));
    return page(list, query);
  }],
  ['GET', /^\/products\/(\d+)$/, ({ db, params }) => {
    const p = db.products.find((x) => x.id === Number(params[0]));
    if (!p) throw notFound('Producto inexistente');
    return p;
  }],
  ['POST', /^\/products$/, ({ db, body }) => {
    const p = { ...productInput(body), id: nextId(db, 'products'), createdAt: now() };
    db.products.push(p);
    return p;
  }],
  ['PUT', /^\/products\/(\d+)$/, ({ db, params, body }) => {
    const p = db.products.find((x) => x.id === Number(params[0]));
    if (!p) throw notFound('Producto inexistente');
    return Object.assign(p, productInput(body));
  }],

  ['GET', /^\/sellers$/, ({ db }) => db.users.filter((u) => u.active).map(({ id, name, email }) => ({ id, name, email })).sort((a, b) => a.name.localeCompare(b.name))],
  ['GET', /^\/rejection-reasons$/, ({ db, query }) => {
    const items = [...db.reasons].filter((r) => query.get('active') !== 'true' || r.active).sort((a, b) => a.name.localeCompare(b.name));
    return { items, total: items.length };
  }],
  ['POST', /^\/rejection-reasons$/, ({ db, body }) => {
    const r = { id: nextId(db, 'reasons'), name: required(body.name, 'name'), active: body.active !== false };
    db.reasons.push(r);
    return r;
  }],
  ['PUT', /^\/rejection-reasons\/(\d+)$/, ({ db, params, body }) => {
    const r = db.reasons.find((x) => x.id === Number(params[0]));
    if (!r) throw notFound('Motivo inexistente');
    return Object.assign(r, { name: required(body.name, 'name'), active: body.active !== false });
  }],

  ['GET', /^\/opportunities$/, ({ db, query }) => {
    const list = oppFilter(db, query).sort((a, b) => b.id - a.id).map((o) => {
      const own = db.quotes.filter((q) => q.opportunityId === o.id).sort((a, b) => a.quantity - b.quantity);
      const price = own.find((q) => q.status === 'aprobado') ?? own.find((q) => q.amount !== null) ?? null;
      return {
        ...o, client: ref(db.clients.find((c) => c.id === o.clientId)), product: ref(db.products.find((p) => p.id === o.productId)),
        responsible: user(db, o.responsibleId), quoteCount: own.length, price,
      };
    });
    return page(list, query);
  }],
  ['GET', /^\/opportunities\/stats$/, ({ db, query }) => {
    const out: Record<string, number> = {};
    for (const o of oppFilter(db, query, false)) out[o.status] = (out[o.status] ?? 0) + 1;
    return out;
  }],
  ['GET', /^\/opportunities\/(\d+)$/, ({ db, params }) => {
    const id = Number(params[0]);
    const o = db.opportunities.find((x) => x.id === id);
    if (!o) throw notFound('Presupuesto inexistente');
    const client = db.clients.find((c) => c.id === o.clientId)!;
    const contact = db.contacts.find((c) => c.id === o.contactId);
    const order = db.orders.find((x) => x.opportunityId === id);
    return {
      ...o,
      client: { id: client.id, name: client.name, email: client.email, type: client.type },
      contact: contact ? { id: contact.id, name: contact.name, email: contact.email } : null,
      product: db.products.find((p) => p.id === o.productId),
      responsible: user(db, o.responsibleId),
      createdBy: user(db, o.createdById),
      rejectionReason: ref(db.reasons.find((r) => r.id === o.rejectionReasonId)),
      quotes: db.quotes.filter((q) => q.opportunityId === id).sort((a, b) => a.quantity - b.quantity || a.id - b.id).map((q) => ({ ...q, expired: isExpired(q) })),
      order: order ? { id: order.id, status: order.status } : null,
    };
  }],
  ['POST', /^\/opportunities$/, ({ db, body }) => {
    const { input, product } = oppInput(db, body);
    const quotes = Array.isArray(body.quotes) ? (body.quotes as Body[]).map(quoteInput) : [];
    const o: DOpportunity = {
      ...input, id: nextId(db, 'opportunities'), responsibleId: input.responsibleId ?? DEMO_USER.id, createdById: DEMO_USER.id,
      status: 'pendiente', rejectionReasonId: null, sentAt: null, approvedAt: null, createdAt: now(),
    };
    db.opportunities.push(o);
    quotes.forEach((q) => insertQuote(db, o.id, q, product));
    return o;
  }],
  ['PUT', /^\/opportunities\/(\d+)$/, ({ db, params, body }) => {
    const { input } = oppInput(db, body);
    return Object.assign(openOpportunity(db, Number(params[0])), input);
  }],
  ['POST', /^\/opportunities\/(\d+)\/quotes$/, ({ db, params, body }) => {
    const o = openOpportunity(db, Number(params[0]));
    return insertQuote(db, o.id, quoteInput(body), db.products.find((p) => p.id === o.productId)!);
  }],
  ['PUT', /^\/opportunities\/(\d+)\/quotes\/(\d+)$/, ({ db, params, body }) => {
    const id = Number(params[0]);
    openOpportunity(db, id);
    const current = db.quotes.find((q) => q.id === Number(params[1]) && q.opportunityId === id);
    if (!current) throw notFound('Cotización inexistente');
    if (!EDITABLE_QUOTE.includes(current.status)) throw conflict('La cotización no se puede modificar');
    const q = quoteInput(body);
    return Object.assign(current, Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined)), { status: q.amount === null ? 'borrador' : 'cotizado' });
  }],
  ['DELETE', /^\/opportunities\/(\d+)\/quotes\/(\d+)$/, ({ db, params }) => {
    const id = Number(params[0]);
    openOpportunity(db, id);
    const i = db.quotes.findIndex((q) => q.id === Number(params[1]) && q.opportunityId === id);
    if (i < 0) throw notFound('Cotización inexistente');
    db.quotes.splice(i, 1);
    return { ok: true };
  }],
  ['POST', /^\/opportunities\/(\d+)\/send$/, ({ db, params }) => {
    const o = openOpportunity(db, Number(params[0]));
    const priced = db.quotes.filter((q) => q.opportunityId === o.id && (q.status === 'cotizado' || q.status === 'enviado'));
    if (!priced.length) throw conflict('No hay cotizaciones con precio para enviar');
    priced.forEach((q) => (q.status = 'enviado'));
    return Object.assign(o, { status: 'enviada', sentAt: now() });
  }],
  ['POST', /^\/opportunities\/(\d+)\/quotes\/(\d+)\/approve$/, ({ db, params, body }) => {
    const o = openOpportunity(db, Number(params[0]));
    const q = db.quotes.find((x) => x.id === Number(params[1]) && x.opportunityId === o.id);
    if (!q) throw notFound('Cotización inexistente');
    if (q.amount === null) throw conflict('La cotización no tiene precio');
    if (!EDITABLE_QUOTE.includes(q.status)) throw conflict('La cotización no se puede aprobar');
    if (isExpired(q)) throw conflict('La cotización está vencida');
    q.status = 'aprobado';
    db.quotes.filter((x) => x.opportunityId === o.id && x.id !== q.id && EDITABLE_QUOTE.includes(x.status)).forEach((x) => (x.status = 'omitido'));
    Object.assign(o, { status: 'aprobada', approvedAt: now() });
    const order = {
      id: nextId(db, 'orders'), opportunityId: o.id, quoteId: q.id, clientId: o.clientId, productId: o.productId, quantity: q.quantity,
      currency: q.currency, amount: q.amount, vatRate: q.vatRate, vatExempt: q.vatExempt, reference: o.reference, status: 'en_espera',
      deliveryDate: isoDate(body.deliveryDate), priority: false, cancelReason: null, createdById: DEMO_USER.id, createdAt: now(), updatedAt: now(),
    };
    db.orders.push(order);
    return order;
  }],
  ['POST', /^\/opportunities\/(\d+)\/deny$/, ({ db, params, body }) => {
    const reasonId = int(body.reasonId, 'reasonId');
    if (!db.reasons.some((r) => r.id === reasonId)) throw badRequest('Motivo de rechazo inexistente');
    return closeOpportunity(db, Number(params[0]), 'denegada', 'denegado', reasonId);
  }],
  ['POST', /^\/opportunities\/(\d+)\/cancel$/, ({ db, params }) => closeOpportunity(db, Number(params[0]), 'cancelada', 'omitido', null)],

  ['GET', /^\/orders$/, ({ db, query }) => {
    const status = query.get('status'), clientId = query.get('clientId'), open = query.get('open'), search = query.get('search')?.trim();
    const list = db.orders
      .filter((o) => !status || o.status === status)
      .filter((o) => !clientId || o.clientId === Number(clientId))
      .filter((o) => open !== 'true' || !FINAL_ORDER.includes(o.status))
      .map((o) => orderView(db, o))
      .filter((o) => !search || contains(o.client?.name, search) || contains(o.product?.name, search) || contains(o.reference, search) || Number(search) === o.id)
      .sort((a, b) => Number(b.priority) - Number(a.priority) || b.id - a.id);
    return page(list, query);
  }],
  ['GET', /^\/orders\/(\d+)$/, ({ db, params }) => orderView(db, getOrder(db, Number(params[0])))],
  ['PUT', /^\/orders\/(\d+)$/, ({ db, params, body }) =>
    Object.assign(getOrder(db, Number(params[0])), { deliveryDate: isoDate(body.deliveryDate), priority: body.priority === true, reference: text(body.reference), updatedAt: now() })],
  ['PATCH', /^\/orders\/(\d+)\/status$/, ({ db, params, body }) => {
    const status = String(body.status);
    if (!ORDER_STATUSES.includes(status)) throw badRequest('status: Invalid enum value');
    const reason = text(body.reason);
    const o = getOrder(db, Number(params[0]));
    if (FINAL_ORDER.includes(o.status)) throw conflict(`La orden ya está ${o.status}`);
    if (status === 'entregado' && o.status !== 'terminado') throw conflict('Solo se puede entregar una orden terminada');
    if (status === 'anulado' && !reason) throw badRequest('Indicá el motivo de anulación');
    return Object.assign(o, { status, cancelReason: status === 'anulado' ? reason : o.cancelReason, updatedAt: now() });
  }],
];

function productInput(b: Body) {
  const vatRate = b.vatRate === undefined || b.vatRate === '' ? 21 : Number(b.vatRate);
  if (Number.isNaN(vatRate) || vatRate < 0 || vatRate > 100) throw badRequest('vatRate: inválido');
  return { name: required(b.name, 'name'), description: text(b.description), vatRate: String(vatRate), vatExempt: b.vatExempt === true, active: b.active !== false };
}

/** Misma firma que api(): resuelve la ruta contra la base simulada. */
export async function mockApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const url = new URL(path, 'http://demo.local');
  const route = routes.find(([m, re]) => m === method && re.test(url.pathname));
  await new Promise((r) => setTimeout(r, 120)); // latencia mínima para que se vean los estados de carga
  const body = typeof init.body === 'string' && init.body ? (JSON.parse(init.body) as Body) : {};
  if (!route) return structuredClone(genericApi(method, url, body)) as T;
  const db = load();
  const result = route[2]({ db, params: url.pathname.match(route[1])!.slice(1), query: url.searchParams, body });
  if (method !== 'GET') save(db);
  return structuredClone(result) as T;
}
