import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../../api';
import { ClientPicker } from '../../components/ClientPicker';
import { dateOnly, money, ORDER_STATUS } from '../../format';
import { Paged, qs, useAction, useResource } from '../../hooks';
import { Badge, ErrorMsg, PageHeader, Pager } from '../../components/ui';
import type { Client } from '../../types';

export const INVOICE_STATUS: Record<string, { label: string; color: string }> = {
  borrador: { label: 'Borrador', color: '#808080' },
  autorizada: { label: 'Autorizada (CAE)', color: '#2e8540' },
  rechazada: { label: 'Rechazada por ARCA', color: '#d92d20' },
  anulada: { label: 'Anulada', color: '#a0a0a0' },
};
const DOC: Record<number, string> = { 80: 'CUIT', 96: 'DNI', 99: 'Consumidor final' };

type ArcaStatus = { env: string; configured: boolean; missing: string[]; cuit: string | null };
type Invoice = {
  id: number; letter: string; pointOfSale: number; number: number | null; issueDate: string; currency: string; net: string; vat: string; total: string;
  status: string; voucherType: number; docType: number; docNumber: string; cae: string | null; caeDueDate: string | null; arcaMessages: string | null;
  client: { id: number; name: string; address?: string | null };
};
type Detail = Invoice & { lines: { id: number; orderId: number | null; description: string; quantity: string; unitPrice: string; vatRate: string; net: string }[]; company: string; arca: ArcaStatus };
type Order = { id: number; quantity: number; status: string; amount: string; currency: string; product: { name: string } };

export const invoiceNumber = (i: Pick<Invoice, 'letter' | 'pointOfSale' | 'number'>) =>
  `${i.letter} ${String(i.pointOfSale).padStart(5, '0')}-${i.number ? String(i.number).padStart(8, '0') : 'borrador'}`;

function ArcaBanner({ s }: { s: ArcaStatus | null }) {
  if (!s) return null;
  return s.configured
    ? <p className="hint">Factura electrónica ARCA: {s.env === 'produccion' ? 'producción' : 'homologación (pruebas)'} · CUIT {s.cuit}</p>
    : <p className="warn">Factura electrónica sin configurar: faltan {s.missing.join(', ')}. Las facturas quedan en borrador hasta cargar el certificado de ARCA.</p>;
}

export function Invoices() {
  const [f, setF] = useState({ status: '', page: 0 });
  const rows = 25;
  const list = useResource<Paged<Invoice>>(`/invoices?${qs({ ...f, rows })}`);
  const arca = useResource<ArcaStatus>('/invoices/arca-status');
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader title="Facturación"><button onClick={() => setCreating(!creating)}>Nueva factura</button></PageHeader>
      <ArcaBanner s={arca.data} />
      {creating && <NewInvoice onDone={() => { setCreating(false); list.reload(); }} />}
      <div className="filters">
        <select value={f.status} onChange={(e) => setF({ ...f, page: 0, status: e.target.value })}>
          <option value="">Todos los estados</option>
          {Object.entries(INVOICE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>
      <ErrorMsg error={list.error} />
      <table>
        <thead><tr><th>Comprobante</th><th>Fecha</th><th>Cliente</th><th className="num">Neto</th><th className="num">IVA</th><th className="num">Total</th><th>CAE</th><th>Estado</th></tr></thead>
        <tbody>
          {list.data?.items.map((i) => (
            <tr key={i.id}>
              <td><Link to={`/facturas/${i.id}`}>Factura {invoiceNumber(i)}</Link></td>
              <td>{dateOnly(i.issueDate)}</td><td>{i.client.name}</td>
              <td className="num">{money(i.net, i.currency)}</td><td className="num">{money(i.vat, i.currency)}</td><td className="num">{money(i.total, i.currency)}</td>
              <td>{i.cae}</td><td><Badge status={i.status} map={INVOICE_STATUS} /></td>
            </tr>
          ))}
          {list.data?.items.length === 0 && <tr><td colSpan={8} className="empty">Sin facturas.</td></tr>}
        </tbody>
      </table>
      {list.data && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}

function NewInvoice({ onDone }: { onDone: () => void }) {
  const [client, setClient] = useState<Client | null>(null);
  const orders = useResource<Paged<Order>>(client ? `/orders?clientId=${client.id}&rows=100` : null);
  const [sel, setSel] = useState<number[]>([]);
  const act = useAction();
  const create = async () => {
    if (await act.run(() => api('/invoices', { method: 'POST', body: JSON.stringify({ orderIds: sel }) }))) onDone();
  };
  const candidates = orders.data?.items.filter((o) => o.status !== 'anulado') ?? [];
  return (
    <div className="card">
      <h3>Nueva factura en borrador</h3>
      <ClientPicker value={client} onChange={(c) => { setClient(c); setSel([]); }} />
      {client && (
        <table>
          <thead><tr><th /><th>Orden</th><th>Producto</th><th className="num">Cantidad</th><th className="num">Importe</th><th>Estado</th></tr></thead>
          <tbody>
            {candidates.map((o) => (
              <tr key={o.id}>
                <td><input type="checkbox" checked={sel.includes(o.id)} onChange={(e) => setSel(e.target.checked ? [...sel, o.id] : sel.filter((x) => x !== o.id))} /></td>
                <td>{o.id}</td><td>{o.product.name}</td><td className="num">{o.quantity}</td><td className="num">{money(o.amount, o.currency)}</td>
                <td><Badge status={o.status} map={ORDER_STATUS} /></td>
              </tr>
            ))}
            {candidates.length === 0 && <tr><td colSpan={6} className="empty">El cliente no tiene órdenes.</td></tr>}
          </tbody>
        </table>
      )}
      <p className="hint">El tipo de comprobante (A, B o C) se elige solo según la condición de IVA de la empresa y del cliente.</p>
      <ErrorMsg error={act.error} />
      <button disabled={act.busy || sel.length === 0} onClick={create}>Crear borrador</button> <button className="secondary" onClick={onDone}>Cancelar</button>
    </div>
  );
}

export function InvoiceDetail() {
  const { id } = useParams();
  const inv = useResource<Detail>(`/invoices/${id}`);
  const act = useAction();
  const d = inv.data;
  if (!d) return <ErrorMsg error={inv.error} />;
  const post = async (path: string) => { if (await act.run(() => api(path, { method: 'POST', body: '{}' }))) inv.reload(); };
  const editable = d.status === 'borrador' || d.status === 'rechazada';
  return (
    <>
      <PageHeader title={`Factura ${invoiceNumber(d)}`}>
        <Badge status={d.status} map={INVOICE_STATUS} />
        {editable && <button disabled={act.busy || !d.arca.configured} title={d.arca.configured ? '' : 'Falta configurar ARCA'} onClick={() => post(`/invoices/${d.id}/authorize`)}>Autorizar en ARCA</button>}
        {editable && <button className="secondary" disabled={act.busy} onClick={() => post(`/invoices/${d.id}/cancel`)}>Anular</button>}
        <button className="secondary" onClick={() => window.print()}>Imprimir</button>
      </PageHeader>
      <ArcaBanner s={d.arca} />
      <ErrorMsg error={act.error} />
      {d.arcaMessages && <p className={d.status === 'rechazada' ? 'warn' : 'hint'}>ARCA: {d.arcaMessages}</p>}
      <div className="card invoice">
        <div className="two-cols">
          <div><strong>{d.company}</strong><br />Punto de venta {d.pointOfSale}<br />Fecha {dateOnly(d.issueDate)}</div>
          <div><strong>{d.client.name}</strong><br />{DOC[d.docType] ?? 'Doc.'} {d.docType === 99 ? '' : d.docNumber}<br />{d.client.address}</div>
        </div>
        <table>
          <thead><tr><th>Descripción</th><th className="num">Cantidad</th><th className="num">Precio unitario</th><th className="num">IVA</th><th className="num">Neto</th></tr></thead>
          <tbody>
            {d.lines.map((l) => (
              <tr key={l.id}><td>{l.description}</td><td className="num">{Number(l.quantity)}</td><td className="num">{money(l.unitPrice, d.currency)}</td><td className="num">{Number(l.vatRate)}%</td><td className="num">{money(l.net, d.currency)}</td></tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={4} className="num">Neto</td><td className="num">{money(d.net, d.currency)}</td></tr>
            <tr><td colSpan={4} className="num">IVA</td><td className="num">{money(d.vat, d.currency)}</td></tr>
            <tr><td colSpan={4} className="num"><strong>Total</strong></td><td className="num"><strong>{money(d.total, d.currency)}</strong></td></tr>
          </tfoot>
        </table>
        {d.cae && <p>CAE {d.cae} · Vence {dateOnly(d.caeDueDate)}</p>}
      </div>
    </>
  );
}
