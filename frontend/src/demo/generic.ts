/**
 * Respaldo genérico de la demo para los módulos que no tienen simulación propia
 * (catálogos, stock, producción, calidad, expedición, sistema).
 * Los ABM se guardan en memoria del navegador; las pantallas de resumen devuelven datos vacíos coherentes.
 */
import { DEMO_USER } from './seed';

type Row = Record<string, unknown> & { id: number };
const KEY = 'gestion-demo-generic-v1';
const store = (): Record<string, Row[]> => JSON.parse(localStorage.getItem(KEY) ?? '{}');
const persist = (s: Record<string, Row[]>) => localStorage.setItem(KEY, JSON.stringify(s));

const SETTINGS = { companyName: 'Imprenta Demo', emailFrom: 'presupuestos@demo.local', quoteEmailDays: 7, quoteValidityDays: 15, usdRate: 1000, invoicePointOfSale: 1, companyIvaCondition: 'RI' };

/** Respuestas fijas para pantallas que no son listados. */
const FIXED: [RegExp, () => unknown][] = [
  [/^\/settings$/, () => ({ ...SETTINGS, ...(store()['/settings']?.[0] ?? {}) })],
  [/^\/users$/, () => [{ ...DEMO_USER, active: true, isSeller: true, supervisorId: null, commissionPct: null, jobProfileIds: [] }]],
  [/^\/me\/job-profiles$/, () => []],
  [/^\/sessions\/current$/, () => null],
  [/^\/my-work$/, () => ({ profiles: [], tickets: [], tasks: [] })],
  [/^\/planning$/, () => ({ sectors: store()['/sectors'] ?? [], machines: store()['/machines'] ?? [], tickets: [], load: [] })],
  [/^\/notifications$/, () => ({ items: [], unread: 0 })],
  [/^\/invoices\/arca-status$/, () => ({ env: 'homologacion', configured: false, missing: ['ARCA_CUIT', 'ARCA_CERT', 'ARCA_KEY'], cuit: null })],
  [/^\/shipments\/pending-orders$/, () => []],
  [/^\/comments\//, () => []],
  [/^\/stats\/commercial$/, () => ({ total: 0, approved: 0, conversion: null, byStatus: [], bySeller: [], byMonth: [] })],
];

export function genericApi(method: string, url: URL, body: Record<string, unknown>): unknown {
  const path = url.pathname;
  if (method === 'GET') {
    const fixed = FIXED.find(([re]) => re.test(path));
    if (fixed) return fixed[1]();
  }
  if (method === 'PUT' && path === '/settings') {
    const s = store();
    s['/settings'] = [{ id: 1, ...body }];
    persist(s);
    return { ...SETTINGS, ...body };
  }
  const m = path.match(/^(\/[a-z-]+)(?:\/(\d+))?$/);
  if (!m) throw new Error(`Esta acción no está disponible en la demo (${method} ${path}). Probala con el sistema instalado.`);
  const [, coll, id] = m;
  const s = store();
  const rows = s[coll] ?? [];
  if (method === 'GET' && !id) {
    const q = (url.searchParams.get('search') ?? '').toLowerCase();
    const onlyActive = url.searchParams.get('active') === 'true';
    const page = Number(url.searchParams.get('page') ?? 0);
    const size = Number(url.searchParams.get('rows') ?? 25);
    const list = rows.filter((r) => (!q || JSON.stringify(r).toLowerCase().includes(q)) && (!onlyActive || r.active !== false));
    return { items: list.slice(page * size, page * size + size), total: list.length };
  }
  if (method === 'GET') {
    const r = rows.find((x) => x.id === Number(id));
    if (!r) throw new Error('Registro inexistente');
    return r;
  }
  if (method === 'POST' && !id) {
    const r = { ...body, id: (rows.at(-1)?.id ?? 0) + 1, createdAt: new Date().toISOString() } as Row;
    s[coll] = [...rows, r];
    persist(s);
    return r;
  }
  if (method === 'PUT' && id) {
    const r = rows.find((x) => x.id === Number(id));
    if (!r) throw new Error('Registro inexistente');
    Object.assign(r, body);
    persist(s);
    return r;
  }
  if (method === 'DELETE' && id) {
    s[coll] = rows.filter((x) => x.id !== Number(id));
    persist(s);
    return { ok: true };
  }
  throw new Error(`Esta acción no está disponible en la demo (${method} ${path}).`);
}
