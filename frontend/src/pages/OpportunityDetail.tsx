import { Fragment, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api';
import { Badge, ErrorMsg, PageHeader } from '../components/ui';
import { dateOnly, dateTime, money, OPP_STATUS, ORDER_STATUS, QUOTE_STATUS } from '../format';
import { useResource } from '../hooks';
import { Opportunity, Quote, Ref } from '../types';

type Draft = { quantity: string; amount: string; currency: 'ARS' | 'USD'; validUntil: string };
const emptyDraft: Draft = { quantity: '', amount: '', currency: 'ARS', validUntil: '' };
const toDraft = (q: Quote): Draft => ({ quantity: String(q.quantity), amount: q.amount ?? '', currency: q.currency, validUntil: q.validUntil ?? '' });
const body = (d: Draft) => JSON.stringify({ quantity: Number(d.quantity), amount: d.amount === '' ? null : Number(d.amount), currency: d.currency, validUntil: d.validUntil || null });

export function OpportunityDetail() {
  const { id } = useParams();
  const opp = useResource<Opportunity>(`/opportunities/${id}`);
  const reasons = useResource<(Ref & { active: boolean })[]>('/rejection-reasons');
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [approving, setApproving] = useState<number | null>(null);
  const [deliveryDate, setDeliveryDate] = useState('');
  const [denying, setDenying] = useState(false);
  const [reasonId, setReasonId] = useState('');
  const [error, setError] = useState('');

  const o = opp.data;
  if (!o) return <ErrorMsg error={opp.error} />;
  const open = o.status === 'pendiente' || o.status === 'enviada';

  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
      setEditing(null);
      setApproving(null);
      setDenying(false);
      await opp.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const call = (path: string, method = 'POST', payload?: string) => api(`/opportunities/${o.id}${path}`, { method, body: payload ?? '{}' });

  const quoteForm = (onSave: () => void) => (
    <tr className="editing">
      <td><input type="number" min={1} value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: e.target.value })} /></td>
      <td>
        <input type="number" min={0} step="0.01" placeholder="Sin precio" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} />
        <select value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value as 'ARS' | 'USD' })}><option>ARS</option><option>USD</option></select>
      </td>
      <td />
      <td><input type="date" value={draft.validUntil} onChange={(e) => setDraft({ ...draft, validUntil: e.target.value })} /></td>
      <td />
      <td className="actions">
        <button onClick={onSave} disabled={!draft.quantity}>Guardar</button>
        <button className="secondary" onClick={() => setEditing(null)}>Cancelar</button>
      </td>
    </tr>
  );

  return (
    <>
      <PageHeader title={`Presupuesto Nº ${o.id}`}>
        <Link to="/presupuestos">Volver</Link>
        {open && <button onClick={() => run(() => call('/send'))}>Marcar como enviado</button>}
        {open && <button className="secondary" onClick={() => setDenying(true)}>Rechazar</button>}
        {open && <button className="secondary" onClick={() => run(() => call('/cancel'))}>Cancelar presupuesto</button>}
      </PageHeader>

      <div className="card grid">
        <div><small>Estado</small><Badge status={o.status} map={OPP_STATUS} /></div>
        <div><small>Cliente</small><Link to={`/clientes/${o.client.id}`}>{o.client.name}</Link>{o.contact && <small> · {o.contact.name}</small>}</div>
        <div><small>Producto</small>{o.product.name}</div>
        <div><small>Responsable</small>{o.responsible?.name ?? '-'}</div>
        <div><small>Creado</small>{dateTime(o.createdAt)} por {o.createdBy.name}</div>
        {o.sentAt && <div><small>Enviado</small>{dateTime(o.sentAt)}</div>}
        {o.approvedAt && <div><small>Aprobado</small>{dateTime(o.approvedAt)}</div>}
        {o.description && <div><small>Descripción</small>{o.description}</div>}
        {o.reference && <div><small>Referencia</small>{o.reference}</div>}
        {o.rejectionReason && <div><small>Motivo de rechazo</small>{o.rejectionReason.name}</div>}
        {o.order && <div><small>Orden</small><Link to={`/ordenes?search=${o.order.id}`}>Nº {o.order.id}</Link> <Badge status={o.order.status} map={ORDER_STATUS} /></div>}
        {o.notes && <div className="full"><small>Notas</small>{o.notes}</div>}
      </div>

      {denying && (
        <div className="card inline-form">
          <label>Motivo de rechazo
            <select value={reasonId} onChange={(e) => setReasonId(e.target.value)}>
              <option value="">Elegí un motivo</option>
              {reasons.data?.filter((r) => r.active).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
          <button disabled={!reasonId} onClick={() => run(() => call('/deny', 'POST', JSON.stringify({ reasonId: Number(reasonId) })))}>Confirmar rechazo</button>
          <button className="secondary" onClick={() => setDenying(false)}>Cancelar</button>
          {reasons.data?.length === 0 && <small>No hay motivos cargados: agregalos en <Link to="/ajustes">Ajustes</Link>.</small>}
        </div>
      )}

      <ErrorMsg error={error} />

      <h3>Cotizaciones</h3>
      <table>
        <thead><tr><th>Cantidad</th><th className="num">Precio total</th><th className="num">Unitario</th><th>Válida hasta</th><th>Estado</th><th /></tr></thead>
        <tbody>
          {o.quotes.map((q) =>
            editing === q.id ? (
              <Fragment key={q.id}>{quoteForm(() => run(() => call(`/quotes/${q.id}`, 'PUT', body(draft))))}</Fragment>
            ) : (
              <tr key={q.id}>
                <td>{q.quantity.toLocaleString('es-AR')}</td>
                <td className="num">{money(q.amount, q.currency)}{q.amount && !q.vatExempt && <small> + IVA {Number(q.vatRate)}%</small>}</td>
                <td className="num">{q.amount ? money(Number(q.amount) / q.quantity, q.currency) : ''}</td>
                <td>{dateOnly(q.validUntil)}</td>
                <td><Badge status={q.expired ? 'vencido' : q.status} map={QUOTE_STATUS} /></td>
                <td className="actions">
                  {open && approving !== q.id && (
                    <>
                      {q.amount && !q.expired && <button onClick={() => { setApproving(q.id); setDeliveryDate(''); }}>Aprobar</button>}
                      <button className="secondary" onClick={() => { setEditing(q.id); setDraft(toDraft(q)); }}>Editar</button>
                      <button className="secondary" onClick={() => run(() => call(`/quotes/${q.id}`, 'DELETE'))}>Borrar</button>
                    </>
                  )}
                  {approving === q.id && (
                    <span className="inline-form">
                      <label>Entrega<input type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} /></label>
                      <button onClick={() => run(() => call(`/quotes/${q.id}/approve`, 'POST', JSON.stringify({ deliveryDate: deliveryDate || null })))}>Confirmar y generar orden</button>
                      <button className="secondary" onClick={() => setApproving(null)}>Cancelar</button>
                    </span>
                  )}
                </td>
              </tr>
            ),
          )}
          {editing === 'new' && quoteForm(() => run(() => call('/quotes', 'POST', body(draft))))}
          {o.quotes.length === 0 && editing !== 'new' && <tr><td colSpan={6} className="empty">Sin cotizaciones.</td></tr>}
        </tbody>
      </table>
      {open && editing === null && (
        <button className="secondary" onClick={() => { setEditing('new'); setDraft(emptyDraft); }}>Agregar cotización</button>
      )}
    </>
  );
}
