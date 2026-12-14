import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import { Badge, ErrorMsg, PageHeader, Pager } from '../components/ui';
import { dateOnly, dateTime, money, ORDER_STATUS } from '../format';
import { Paged, qs, useResource } from '../hooks';
import { Order } from '../types';

const FINAL = ['entregado', 'anulado'];

export function Orders() {
  const [params] = useSearchParams();
  const [f, setF] = useState({ status: '', search: params.get('search') ?? '', open: 'true', page: 0 });
  const rows = 25;
  const list = useResource<Paged<Order>>(`/orders?${qs({ ...f, open: f.status ? '' : f.open, rows })}`);
  const [cancelling, setCancelling] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const set = (patch: Partial<typeof f>) => setF({ ...f, page: 0, ...patch });

  const change = async (o: Order, status: string, why?: string) => {
    setError('');
    try {
      await api(`/orders/${o.id}/status`, { method: 'PATCH', body: JSON.stringify({ status, reason: why }) });
      setCancelling(null);
      await list.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const togglePriority = async (o: Order) => {
    await api(`/orders/${o.id}`, { method: 'PUT', body: JSON.stringify({ priority: !o.priority, deliveryDate: o.deliveryDate, reference: o.reference }) });
    await list.reload();
  };

  return (
    <>
      <PageHeader title="Órdenes" />
      <div className="filters">
        <input placeholder="Buscar por Nº, cliente, producto o referencia" value={f.search} onChange={(e) => set({ search: e.target.value })} />
        <select value={f.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Todos los estados</option>
          {Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        {!f.status && <label className="check"><input type="checkbox" checked={f.open === 'true'} onChange={(e) => set({ open: e.target.checked ? 'true' : '' })} />Solo abiertas</label>}
      </div>
      <ErrorMsg error={error || list.error} />
      <table>
        <thead><tr><th>Nº</th><th>Creada</th><th>Cliente</th><th>Producto</th><th className="num">Cantidad</th><th className="num">Precio</th><th>Entrega</th><th>Estado</th><th /></tr></thead>
        <tbody>
          {list.data?.items.map((o) => (
            <tr key={o.id} className={o.priority ? 'priority' : ''}>
              <td>{o.id}{o.priority && <span className="prio" title="Prioritaria" aria-label="Prioritaria">★</span>}</td>
              <td>{dateTime(o.createdAt)}</td>
              <td>{o.client.name}</td>
              <td>{o.product.name} <small><Link to={`/presupuestos/${o.opportunityId}`}>presup. {o.opportunityId}</Link></small></td>
              <td className="num">{o.quantity.toLocaleString('es-AR')}</td>
              <td className="num">{money(o.amount, o.currency)}</td>
              <td>{dateOnly(o.deliveryDate)}</td>
              <td>
                {FINAL.includes(o.status) ? (
                  <Badge status={o.status} map={ORDER_STATUS} />
                ) : (
                  <select value={o.status} onChange={(e) => (e.target.value === 'anulado' ? (setCancelling(o.id), setReason('')) : change(o, e.target.value))}>
                    {Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k} disabled={k === 'entregado' && o.status !== 'terminado'}>{v.label}</option>)}
                  </select>
                )}
                {o.cancelReason && <small> {o.cancelReason}</small>}
              </td>
              <td className="actions">
                {!FINAL.includes(o.status) && <button className="secondary" onClick={() => togglePriority(o)}>{o.priority ? 'Quitar prioridad' : 'Prioritaria'}</button>}
                {cancelling === o.id && (
                  <span className="inline-form">
                    <input placeholder="Motivo de anulación" value={reason} onChange={(e) => setReason(e.target.value)} />
                    <button disabled={!reason} onClick={() => change(o, 'anulado', reason)}>Anular</button>
                    <button className="secondary" onClick={() => setCancelling(null)}>Cancelar</button>
                  </span>
                )}
              </td>
            </tr>
          ))}
          {list.data?.items.length === 0 && <tr><td colSpan={9} className="empty">No hay órdenes con estos filtros.</td></tr>}
        </tbody>
      </table>
      {list.data && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}
